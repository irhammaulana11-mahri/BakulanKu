/** Payments, expenses, cashier shifts, the cash book, customers, receivables and reminders. */
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, money, at, createdAt } from './schema-base';
import { paymentChannel, paymentStatus, expenseCategory, cashDirection, cashSource, receivableKind } from './schema-enums';
import { users, stores } from './schema-accounts';
import { orders, orderItems } from './schema-orders';
import { planRequests } from './schema-billing';

/**
 * Cost of goods of one order line, saved when the sale happens. Kept beside `item_pesanan`
 * because buyers can read their own lines. Null cost means it was not known.
 */
export const orderItemCosts = pgTable('item_pesanan_modal', {
  orderItemId: uuid('item_pesanan_id').primaryKey(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  cost: money('hpp'),
}, (t) => [
  foreignKey({ name: 'modal_item_fk', columns: [t.orderItemId, t.storeId], foreignColumns: [orderItems.id, orderItems.storeId] }),
  check('modal_tidak_negatif', sql`${t.cost} IS NULL OR ${t.cost} >= 0`),
]);

export const payments = pgTable('pembayaran', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  orderId: uuid('pesanan_id').notNull(),
  channel: paymentChannel('kanal').notNull(),
  status: paymentStatus('status').notNull().default('menunggu'),
  amount: money('jumlah').notNull(),
  provider: text('penyedia'),
  providerReference: text('referensi_penyedia'),
  paidAt: at('dibayar_pada'),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: 'bayar_pesanan_fk', columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  unique('bayar_referensi').on(t.provider, t.providerReference),
  uniqueIndex('bayar_lunas_sekali').on(t.orderId).where(sql`status = 'lunas'`),
  check('bayar_positif', sql`${t.amount} > 0`),
]);

/** One file of proof for a request (append-only). The bytes are on the data disk, named by store and id. */
export const paymentProofs = pgTable('bukti_bayar', {
  id: id(),
  requestId: uuid('permohonan_id').notNull(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  contentType: text('jenis').notNull(),
  size: integer('ukuran').notNull(),
  uploadedBy: uuid('diunggah_oleh').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: 'bukti_bayar_permohonan_fk', columns: [t.requestId, t.storeId], foreignColumns: [planRequests.id, planRequests.storeId] }),
  index('bukti_bayar_permohonan_idx').on(t.requestId, t.createdAt),
  check('bukti_bayar_jenis', sql`${t.contentType} IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')`),
  check('bukti_bayar_ukuran', sql`${t.size} BETWEEN 1 AND 5242880`),
]);

export const expenses = pgTable('pengeluaran', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  category: expenseCategory('kategori').notNull(),
  amount: money('jumlah').notNull(),
  note: text('catatan'),
  receiptPhotoKey: text('foto_nota'),
  /** Migration 0067: `tunai` empties the drawer, `non_tunai` (transfer, QRIS) does not. */
  channel: text('kanal').$type<'tunai' | 'non_tunai'>().notNull().default('tunai'),
  date: date('tanggal').notNull(),
  recordedBy: uuid('dicatat_oleh').notNull().references(() => users.id),
  idempotencyKey: text('idempotency_key'),
  voidedAt: at('dibatalkan_pada'),
  voidedBy: uuid('dibatalkan_oleh').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  unique('pengeluaran_id_toko').on(t.id, t.storeId),
  unique('pengeluaran_idempotensi').on(t.storeId, t.idempotencyKey),
  index('pengeluaran_tanggal_idx').on(t.storeId, t.date),
  check('pengeluaran_positif', sql`${t.amount} > 0`),
  check('pengeluaran_kanal', sql`${t.channel} IN ('tunai', 'non_tunai')`),
]);

/**
 * Migration 0067: a cashier's shift at the till. One open shift per store. Closing computes the cash that should be in the drawer and
 * records the difference against what was counted, in the cashier's name. A closed shift never changes, and closing writes nothing to the cash book.
 */
export const cashierShifts = pgTable('shift_kasir', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  cashierId: uuid('kasir_id').notNull().references(() => users.id),
  openedAt: timestamp('dibuka_pada', { withTimezone: true }).notNull().defaultNow(),
  closedAt: at('ditutup_pada'),
  closedBy: uuid('ditutup_oleh').references(() => users.id),
  openingFloat: money('modal_awal').notNull().default(0),
  expectedCash: bigint('tunai_sistem', { mode: 'number' }),
  countedCash: money('tunai_fisik'),
  difference: bigint('selisih', { mode: 'number' }),
  /** What came in without touching the drawer during the shift: `{ qris, transfer, bon }` in rupiah. */
  nonCashSummary: jsonb('ringkasan_nontunai').$type<{ qris: number; transfer: number; bon: number }>(),
  note: text('catatan'),
  status: text('status').$type<'buka' | 'tutup'>().notNull().default('buka'),
  idempotencyKey: text('idempotency_key'),
}, (t) => [
  unique('shift_kasir_id_toko').on(t.id, t.storeId),
  unique('shift_kasir_idempotensi').on(t.storeId, t.idempotencyKey),
  uniqueIndex('shift_kasir_satu_buka').on(t.storeId).where(sql`status = 'buka'`),
  index('shift_kasir_riwayat_idx').on(t.storeId, t.openedAt.desc()),
]);

/** Append-only. A correction is a new row pointing at the one it reverses. */
export const cashEntries = pgTable('kas', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  direction: cashDirection('arah').notNull(),
  amount: money('jumlah').notNull(),
  source: cashSource('sumber').notNull(),
  channel: paymentChannel('kanal'),
  orderId: uuid('pesanan_id'),
  expenseId: uuid('pengeluaran_id'),
  /** The bon payment this cash-in belongs to (source `bayar_bon`), so a cancellation finds it without guessing. */
  receivableId: uuid('piutang_id'),
  reversesId: uuid('membalik_id'),
  description: text('keterangan'),
  date: date('tanggal').notNull(),
  recordedBy: uuid('dicatat_oleh').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  unique('kas_id_toko').on(t.id, t.storeId),
  unique('kas_dibalik_sekali').on(t.reversesId),
  foreignKey({ name: 'kas_pesanan_fk', columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  foreignKey({ name: 'kas_pengeluaran_fk', columns: [t.expenseId, t.storeId], foreignColumns: [expenses.id, expenses.storeId] }),
  foreignKey({ name: 'kas_balik_fk', columns: [t.reversesId, t.storeId], foreignColumns: [t.id, t.storeId] }),
  foreignKey({ name: 'kas_piutang_fk', columns: [t.receivableId, t.storeId], foreignColumns: [receivables.id, receivables.storeId] }),
  uniqueIndex('kas_sekali_per_piutang').on(t.receivableId).where(sql`membalik_id IS NULL`),
  check('kas_bayar_bon_piutang', sql`(${t.source} = 'bayar_bon') = (${t.receivableId} IS NOT NULL)`),
  uniqueIndex('kas_sekali_per_pesanan').on(t.orderId).where(sql`membalik_id IS NULL`),
  uniqueIndex('kas_sekali_per_pengeluaran').on(t.expenseId).where(sql`membalik_id IS NULL`),
  index('kas_tanggal_idx').on(t.storeId, t.date),
  check('kas_positif', sql`${t.amount} > 0`),
  check('kas_koreksi', sql`(${t.source} = 'koreksi') = (${t.reversesId} IS NOT NULL)`),
]);

/** Customer credit (bon), also append-only: balance = sum(utang) - sum(bayar). */
/**
 * A customer who may take goods on credit (bon). The name is the store's own label; the number may be missing (no reminders then).
 * `creditLimit` null means no limit. The balance is never stored: it is worked out from `piutang`.
 */
export const customers = pgTable('pelanggan', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  name: text('nama').notNull(),
  phone: text('no_wa'),
  creditLimit: money('batas_bon'),
  remindersOn: boolean('pengingat_aktif').notNull().default(true),
  isActive: boolean('aktif').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [
  unique('pelanggan_id_toko').on(t.id, t.storeId),
  uniqueIndex('pelanggan_nama_unik').on(t.storeId, sql`lower(trim(${t.name}))`),
  uniqueIndex('pelanggan_no_wa_unik').on(t.storeId, t.phone).where(sql`no_wa IS NOT NULL`),
  check('pelanggan_nama_diisi', sql`length(trim(${t.name})) BETWEEN 1 AND 100`),
  check('pelanggan_no_wa_format', sql`${t.phone} IS NULL OR ${t.phone} ~ '^\\+[0-9]{8,15}$'`),
  check('pelanggan_batas_positif', sql`${t.creditLimit} IS NULL OR ${t.creditLimit} > 0`),
]);

export const receivables = pgTable('piutang', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  customerId: uuid('pelanggan_id').notNull(),
  customerUserId: uuid('pelanggan_user_id').references(() => users.id),
  kind: receivableKind('jenis').notNull(),
  amount: money('jumlah').notNull(),
  orderId: uuid('pesanan_id'),
  reversesId: uuid('membalik_id'),
  note: text('catatan'),
  recordedBy: uuid('dicatat_oleh').notNull().references(() => users.id),
  idempotencyKey: text('idempotency_key'),
  createdAt: createdAt(),
}, (t) => [
  unique('piutang_idempotensi').on(t.storeId, t.idempotencyKey),
  unique('piutang_id_toko').on(t.id, t.storeId),
  unique('piutang_dibalik_sekali').on(t.reversesId),
  foreignKey({ name: 'piutang_pesanan_fk', columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  foreignKey({ name: 'piutang_balik_fk', columns: [t.reversesId, t.storeId], foreignColumns: [t.id, t.storeId] }),
  foreignKey({ name: 'piutang_pelanggan_fk', columns: [t.customerId, t.storeId], foreignColumns: [customers.id, customers.storeId] }),
  index('piutang_pelanggan_idx').on(t.storeId, t.customerId, t.createdAt),
  check('piutang_positif', sql`${t.amount} > 0`),
]);

/**
 * Which reminders of a running bon went out (at most three per cycle). A cycle starts at the first debt after the balance was last
 * zero. No grants: only the worker's functions touch it.
 */
export const creditReminders = pgTable('pengingat_bon', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  customerId: uuid('pelanggan_id').notNull(),
  cycleStart: at('siklus_mulai').notNull(),
  sequence: integer('urutan').notNull(),
  outcome: text('hasil').notNull(),
  sentAt: at('dikirim_pada').notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: 'pengingat_bon_pelanggan_fk', columns: [t.customerId, t.storeId], foreignColumns: [customers.id, customers.storeId] }),
  unique('pengingat_bon_sekali').on(t.customerId, t.cycleStart, t.sequence),
  check('pengingat_bon_urutan', sql`${t.sequence} BETWEEN 1 AND 3`),
  check('pengingat_bon_hasil', sql`${t.outcome} IN ('terkirim', 'gagal')`),
]);

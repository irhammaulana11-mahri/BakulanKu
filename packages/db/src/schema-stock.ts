/** Stock balances and movements, transfers between stalls, suppliers, purchases and stock takes. */
import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, pgTable, primaryKey, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, money, at, createdAt, stockQuantity } from './schema-base';
import { stockMovementKind } from './schema-enums';
import { users, stores } from './schema-accounts';
import { products } from './schema-catalog';
import { orderItems } from './schema-orders';
import { expenses } from './schema-money';

/**
 * Balance in base units, plus what that stock cost. Staff only: `produk` is public, this is not.
 * The database creates the row with the product and moves it from `stok_mutasi`; the app may
 * only set the minimum.
 */
export const productStock = pgTable('produk_stok', {
  productId: uuid('produk_id').primaryKey(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  onHand: stockQuantity('stok').notNull().default('0'),
  minimum: stockQuantity('stok_minimum'),
  value: money('nilai_stok').notNull().default(0),
}, (t) => [
  foreignKey({ name: 'stok_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  index('produk_stok_toko_idx').on(t.storeId),
  check('stok_minimum_wajar', sql`${t.minimum} IS NULL OR ${t.minimum} >= 0`),
]);

/** Append-only. `quantity` and `value` (cost) are signed; a mistake is fixed by another row. */
export const stockMovements = pgTable('stok_mutasi', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  productId: uuid('produk_id').notNull(),
  kind: stockMovementKind('jenis').notNull(),
  quantity: stockQuantity('jumlah').notNull(),
  value: money('nilai').notNull().default(0),
  orderItemId: uuid('item_pesanan_id'),
  /** Groups the rows of one stock-take (phase 3). */
  stockTakeId: uuid('opname_id'),
  /** Migration 0068: the transfer between two stalls this row belongs to. */
  transferId: uuid('transfer_id'),
  reason: text('alasan'),
  recordedBy: uuid('dicatat_oleh').references(() => users.id),
  idempotencyKey: text('idempotency_key'),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: 'mutasi_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  foreignKey({ name: 'mutasi_item_fk', columns: [t.orderItemId, t.storeId], foreignColumns: [orderItems.id, orderItems.storeId] }),
  foreignKey({ name: 'mutasi_opname_fk', columns: [t.stockTakeId, t.storeId], foreignColumns: [stockTakes.id, stockTakes.storeId] }),
  unique('mutasi_id_toko').on(t.id, t.storeId),
  unique('mutasi_idempotensi').on(t.storeId, t.idempotencyKey),
  uniqueIndex('mutasi_sekali_per_item').on(t.orderItemId, t.productId).where(sql`jenis = 'keluar'`),
  index('mutasi_produk_idx').on(t.storeId, t.productId, t.createdAt),
  check('mutasi_arah', sql`${t.quantity} <> 0
    AND (${t.kind} <> 'masuk' OR ${t.quantity} > 0)
    AND (${t.kind} NOT IN ('keluar', 'rusak') OR ${t.quantity} < 0)
    AND (CASE WHEN ${t.quantity} > 0 THEN ${t.value} >= 0 ELSE ${t.value} <= 0 END)`),
  check('mutasi_beralasan', sql`${t.kind} NOT IN ('penyesuaian', 'rusak') OR length(trim(coalesce(${t.reason}, ''))) > 0`),
]);

/**
 * Migration 0068: stock moved between two stalls of one owner. Written only by `buat_transfer_stok` and `batalkan_transfer_stok` (SECURITY
 * DEFINER); the app role may only read, and only as the owner of the group. `groupStoreId` is the main stall of the group.
 */
export const stockTransfers = pgTable('transfer_stok', {
  id: id(),
  groupStoreId: uuid('induk_toko_id').notNull().references(() => stores.id),
  fromStoreId: uuid('dari_toko_id').notNull().references(() => stores.id),
  toStoreId: uuid('ke_toko_id').notNull().references(() => stores.id),
  number: integer('nomor').notNull(),
  note: text('catatan'),
  status: text('status').$type<'selesai' | 'dibatalkan'>().notNull().default('selesai'),
  createdBy: uuid('dibuat_oleh').notNull().references(() => users.id),
  cancelledAt: at('dibatalkan_pada'),
  cancelledBy: uuid('dibatalkan_oleh').references(() => users.id),
  cancelReason: text('alasan_batal'),
  idempotencyKey: text('idempotency_key'),
  createdAt: createdAt(),
}, (t) => [
  unique('transfer_stok_nomor').on(t.groupStoreId, t.number),
  unique('transfer_stok_idempotensi').on(t.fromStoreId, t.idempotencyKey),
  index('transfer_stok_riwayat_idx').on(t.groupStoreId, t.createdAt.desc()),
]);

export const stockTransferItems = pgTable('transfer_stok_item', {
  id: id(),
  transferId: uuid('transfer_id').notNull().references(() => stockTransfers.id),
  fromStoreId: uuid('dari_toko_id').notNull().references(() => stores.id),
  toStoreId: uuid('ke_toko_id').notNull().references(() => stores.id),
  fromProductId: uuid('dari_produk_id').notNull(),
  toProductId: uuid('ke_produk_id').notNull(),
  quantity: stockQuantity('jumlah').notNull(),
  /** The cost that moved with the stock, saved when it happened. */
  costValue: money('nilai_hpp').notNull().default(0),
}, (t) => [
  foreignKey({ name: 'transfer_item_dari_fk', columns: [t.fromProductId, t.fromStoreId], foreignColumns: [products.id, products.storeId] }),
  foreignKey({ name: 'transfer_item_ke_fk', columns: [t.toProductId, t.toStoreId], foreignColumns: [products.id, products.storeId] }),
  index('transfer_stok_item_idx').on(t.transferId),
]);

/** A seller the store buys from. The phone number is personal data: never logged, never sent anywhere. */
export const suppliers = pgTable('pemasok', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  name: text('nama').notNull(),
  phone: text('no_wa'),
  note: text('catatan'),
  isActive: boolean('aktif').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [
  unique('pemasok_id_toko').on(t.id, t.storeId),
  uniqueIndex('pemasok_nama_unik').on(t.storeId, sql`lower(trim(${t.name}))`),
  check('pemasok_nama_diisi', sql`length(trim(${t.name})) BETWEEN 1 AND 100`),
]);

/**
 * One purchase of goods. Stock, cost, the expense and the cash entry are written with it in one transaction (rule 12). Only the
 * cancellation columns may change afterwards; a cancelled purchase is undone by reversing rows, never by deleting.
 */
export const purchases = pgTable('kulakan', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  supplierId: uuid('pemasok_id'),
  date: date('tanggal').notNull(),
  total: money('total').notNull(),
  note: text('catatan'),
  expenseId: uuid('pengeluaran_id').notNull(),
  recordedBy: uuid('dicatat_oleh').notNull().references(() => users.id),
  idempotencyKey: text('idempotency_key'),
  voidedAt: at('dibatalkan_pada'),
  voidedBy: uuid('dibatalkan_oleh').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  unique('kulakan_id_toko').on(t.id, t.storeId),
  unique('kulakan_idempotensi').on(t.storeId, t.idempotencyKey),
  unique('kulakan_pengeluaran').on(t.expenseId),
  foreignKey({ name: 'kulakan_pemasok_fk', columns: [t.supplierId, t.storeId], foreignColumns: [suppliers.id, suppliers.storeId] }),
  foreignKey({ name: 'kulakan_pengeluaran_fk', columns: [t.expenseId, t.storeId], foreignColumns: [expenses.id, expenses.storeId] }),
  index('kulakan_tanggal_idx').on(t.storeId, t.date),
  check('kulakan_total_positif', sql`${t.total} > 0`),
  check('kulakan_tanggal_wajar', sql`${t.date} > date '2000-01-01'`),
  check('kulakan_batal_berpasangan', sql`(${t.voidedAt} IS NULL) = (${t.voidedBy} IS NULL)`),
]);

/** A line of a purchase: how much came in (base units) and what it cost in all. The cost per unit is worked out, never typed. */
export const purchaseItems = pgTable('item_kulakan', {
  id: id(),
  purchaseId: uuid('kulakan_id').notNull(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  productId: uuid('produk_id').notNull(),
  quantity: stockQuantity('jumlah').notNull(),
  cost: money('harga_total').notNull(),
  movementId: uuid('mutasi_id').notNull(),
}, (t) => [
  unique('item_kulakan_mutasi').on(t.movementId),
  foreignKey({ name: 'item_kulakan_kulakan_fk', columns: [t.purchaseId, t.storeId], foreignColumns: [purchases.id, purchases.storeId] }),
  foreignKey({ name: 'item_kulakan_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  foreignKey({ name: 'item_kulakan_mutasi_fk', columns: [t.movementId, t.storeId], foreignColumns: [stockMovements.id, stockMovements.storeId] }),
  index('item_kulakan_idx').on(t.purchaseId),
  index('item_kulakan_produk_idx').on(t.storeId, t.productId),
  check('item_kulakan_positif', sql`${t.quantity} > 0 AND ${t.cost} > 0`),
]);

/** A count of many products on one day. Finishing it writes every difference as an adjustment, all in one transaction. */
export const stockTakes = pgTable('stok_opname', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  date: date('tanggal').notNull(),
  status: text('status').notNull().default('berjalan'),
  note: text('catatan'),
  recordedBy: uuid('dicatat_oleh').notNull().references(() => users.id),
  finishedAt: at('selesai_pada'),
  createdAt: createdAt(),
}, (t) => [
  unique('opname_id_toko').on(t.id, t.storeId),
  index('opname_tanggal_idx').on(t.storeId, t.date),
  check('opname_status', sql`${t.status} IN ('berjalan', 'selesai')`),
  check('opname_selesai_berpasangan', sql`(${t.status} = 'selesai') = (${t.finishedAt} IS NOT NULL)`),
]);

/** What the books said when the count started, and what was counted. Null `counted` = not counted yet (left out when finishing). */
export const stockTakeLines = pgTable('baris_opname', {
  stockTakeId: uuid('opname_id').notNull(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  productId: uuid('produk_id').notNull(),
  recorded: stockQuantity('jumlah_tercatat').notNull(),
  counted: stockQuantity('jumlah_hitung'),
}, (t) => [
  primaryKey({ name: 'baris_opname_pk', columns: [t.stockTakeId, t.productId] }),
  foreignKey({ name: 'baris_opname_opname_fk', columns: [t.stockTakeId, t.storeId], foreignColumns: [stockTakes.id, stockTakes.storeId] }),
  foreignKey({ name: 'baris_opname_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  check('baris_opname_tidak_negatif', sql`${t.counted} IS NULL OR ${t.counted} >= 0`),
]);

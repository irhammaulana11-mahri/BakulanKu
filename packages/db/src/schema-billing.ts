/** Subscriptions, invoices, plan requests, plan prices and the platform bank account. */
import { sql } from 'drizzle-orm';
import { bigint, check, date, index, integer, pgTable, primaryKey, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, money, at, createdAt } from './schema-base';
import { plan, billingCycle, invoiceStatus, planRequestStatus } from './schema-enums';
import { users, stores } from './schema-accounts';

export const subscriptions = pgTable('langganan', {
  storeId: uuid('toko_id').primaryKey().references(() => stores.id),
  plan: plan('paket').notNull().default('pemula'),
  cycle: billingCycle('siklus').notNull().default('bulanan'),
  trialEndsAt: at('uji_coba_sampai'),
  currentPeriodEndsAt: at('periode_berakhir'),
  createdAt: createdAt(),
});

export const invoices = pgTable('tagihan', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  plan: plan('paket').notNull(),
  amount: money('jumlah').notNull(),
  status: invoiceStatus('status').notNull().default('belum_dibayar'),
  periodStart: date('periode_mulai').notNull(),
  periodEnd: date('periode_selesai').notNull(),
  dueDate: date('jatuh_tempo').notNull(),
  paidAt: at('dibayar_pada'),
  providerReference: text('referensi_penyedia').unique(),
  /** W-07d 3b: the cycle the invoice is for (how long a payment adds) and how the money came in by manual transfer. */
  cycle: billingCycle('siklus').notNull().default('bulanan'),
  manualReference: text('referensi_manual'),
  createdAt: createdAt(),
}, (t) => [
  // A cancelled invoice may be issued again for the same period; a live one (unpaid or paid) is unique per period.
  uniqueIndex('tagihan_per_periode').on(t.storeId, t.periodStart).where(sql`${t.status} <> 'batal'`),
  check('tagihan_positif', sql`${t.amount} > 0`),
  check('tagihan_lunas_berwaktu', sql`(${t.status} = 'lunas') = (${t.paidAt} IS NOT NULL)`),
]);

/**
 * Migration 0032: the owner asks for a plan and a cycle, pays by transfer, uploads proof, and an admin approves or refuses. Only an
 * approval changes the subscription. `amount` is copied from `harga_paket` by a trigger when the request is made.
 */
export const planRequests = pgTable('permohonan_paket', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  plan: plan('paket').notNull(),
  cycle: billingCycle('siklus').notNull(),
  amount: bigint('jumlah', { mode: 'number' }).notNull().default(0),
  status: planRequestStatus('status').notNull().default('menunggu_bukti'),
  requestedBy: uuid('diajukan_oleh').notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: at('diperbarui_pada').notNull().defaultNow(),
  reviewedBy: uuid('diperiksa_oleh').references(() => users.id),
  reviewedAt: at('diperiksa_pada'),
  refusalReason: text('alasan_tolak'),
  invoiceId: uuid('tagihan_id').references(() => invoices.id),
}, (t) => [
  unique('permohonan_id_toko').on(t.id, t.storeId),
  uniqueIndex('permohonan_terbuka').on(t.storeId).where(sql`status IN ('menunggu_bukti', 'menunggu_review')`),
  index('permohonan_antrean_idx').on(t.status, t.createdAt),
  check('permohonan_paket_berbayar', sql`${t.plan} <> 'pemula'`),
  check('permohonan_jumlah_positif', sql`${t.amount} > 0`),
]);

/** W-07d 3b: prices set by an admin per paid plan and cycle. `harga` null = not set yet (cannot be invoiced); 0 = free. */
export const planPrices = pgTable('harga_paket', {
  plan: plan('paket').notNull(),
  cycle: billingCycle('siklus').notNull(),
  price: bigint('harga', { mode: 'number' }),
  updatedAt: at('diubah_pada').notNull().defaultNow(),
  updatedBy: uuid('diubah_oleh').references(() => users.id),
}, (t) => [
  primaryKey({ name: 'harga_paket_pk', columns: [t.plan, t.cycle] }),
  check('harga_paket_berbayar', sql`${t.plan} <> 'pemula'`),
  check('harga_paket_batas', sql`${t.price} IS NULL OR (${t.price} >= 0 AND ${t.price} <= 100000000)`),
]);

/** W-07d 3b: the platform's own account for subscription transfers. One row, readable by an admin only. */
export const platformBankAccount = pgTable('rekening_platform', {
  id: integer('id').primaryKey().default(1),
  bankName: text('bank'),
  accountNumber: text('nomor_rekening'),
  accountHolder: text('nama_pemilik'),
  updatedAt: at('diubah_pada').notNull().defaultNow(),
  updatedBy: uuid('diubah_oleh').references(() => users.id),
}, (t) => [
  check('rekening_platform_satu_baris', sql`${t.id} = 1`),
  check('rekening_platform_lengkap', sql`(${t.bankName} IS NULL) = (${t.accountNumber} IS NULL) AND (${t.bankName} IS NULL) = (${t.accountHolder} IS NULL)`),
  check('rekening_platform_nomor', sql`${t.accountNumber} IS NULL OR ${t.accountNumber} ~ '^[0-9]{6,20}$'`),
]);

/** W-07d 3b-4: which overdue reminders were already sent. No grants: only the worker's functions touch it. */
export const invoiceReminders = pgTable('pengingat_tagihan', {
  invoiceId: uuid('tagihan_id').notNull().references(() => invoices.id),
  kind: text('jenis').notNull(),
  sentAt: at('dikirim_pada').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.invoiceId, t.kind] }),
  check('pengingat_tagihan_jenis', sql`${t.kind} IN ('h1', 'h5')`),
]);

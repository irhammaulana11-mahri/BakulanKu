/** Workers, attendance, pay rules, advances and payslips. */
import { ATTENDANCE_SOURCES, ATTENDANCE_STATUSES, PAY_KINDS, PAYSLIP_STATUSES } from '@bakulanku/shared';
import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, pgTable, smallint, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, money, at, createdAt } from './schema-base';
import { users, stores } from './schema-accounts';
import { expenses } from './schema-money';

/** Migration 0062: the people who work in a stall, with or without an account of their own. Never deleted: a worker is made inactive. */
export const workers = pgTable('pekerja', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  name: text('nama').notNull(),
  /** Free text chosen by the owner: kasir, helper, penimbang… In stage 1 only a label. */
  task: text('tugas').notNull().default('helper'),
  /** ISO weekdays the worker is expected: 1 Monday to 7 Sunday. */
  workDays: smallint('hari_kerja').array().notNull(),
  /** The employee account that records this worker's own attendance, if there is one. */
  userId: uuid('user_id').references(() => users.id),
  active: boolean('aktif').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [
  unique('pekerja_id_toko').on(t.id, t.storeId),
  uniqueIndex('pekerja_user_unik').on(t.storeId, t.userId).where(sql`${t.userId} IS NOT NULL`),
  index('pekerja_toko_idx').on(t.storeId),
  check('pekerja_nama', sql`char_length(btrim(${t.name})) BETWEEN 2 AND 80`),
  check('pekerja_tugas', sql`char_length(btrim(${t.task})) BETWEEN 1 AND 40`),
  check('pekerja_hari', sql`cardinality(${t.workDays}) BETWEEN 1 AND 7 AND ${t.workDays} <@ ARRAY[1,2,3,4,5,6,7]::smallint[]`),
]);

/** Migration 0062: one row per worker per day. A correction changes the row; the audit log keeps old and new. */
export const attendance = pgTable('absensi', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  workerId: uuid('pekerja_id').notNull(),
  date: date('tanggal').notNull(),
  status: text('status', { enum: ATTENDANCE_STATUSES }).notNull(),
  clockIn: at('jam_masuk'),
  clockOut: at('jam_pulang'),
  note: text('catatan'),
  recordedBy: uuid('dicatat_oleh').notNull().references(() => users.id),
  source: text('sumber', { enum: ATTENDANCE_SOURCES }).notNull(),
  createdAt: createdAt(),
  updatedAt: at('diubah_pada').notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: 'absensi_pekerja_fk', columns: [t.workerId, t.storeId], foreignColumns: [workers.id, workers.storeId] }),
  unique('absensi_satu_hari').on(t.workerId, t.date),
  index('absensi_tanggal_idx').on(t.storeId, t.date),
  check('absensi_status', sql`${t.status} IN ('hadir', 'izin', 'sakit', 'alpa', 'libur')`),
  check('absensi_sumber', sql`${t.source} IN ('pemilik', 'mandiri')`),
  check('absensi_jam', sql`${t.clockIn} IS NULL OR ${t.clockOut} IS NULL OR ${t.clockOut} >= ${t.clockIn}`),
]);

/** Migration 0063: what a worker is paid, from a date on. A new rule adds a row; the one in force is the latest starting on or before the period. */
export const payRules = pgTable('aturan_gaji', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  workerId: uuid('pekerja_id').notNull(),
  effectiveFrom: date('berlaku_dari').notNull(),
  kind: text('jenis', { enum: PAY_KINDS }).notNull(),
  amount: money('nominal'),
  /** Basis points: 1% = 100. Only for `bagi_hasil`. */
  percentBp: integer('persen_bp'),
  paidLeave: boolean('izin_dibayar').notNull().default(false),
  paidSick: boolean('sakit_dibayar').notNull().default(true),
  createdBy: uuid('dibuat_oleh').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  unique('aturan_gaji_id_toko').on(t.id, t.storeId),
  unique('aturan_gaji_satu_tanggal').on(t.workerId, t.effectiveFrom),
  foreignKey({ name: 'aturan_gaji_pekerja_fk', columns: [t.workerId, t.storeId], foreignColumns: [workers.id, workers.storeId] }),
  check('aturan_gaji_jenis', sql`(${t.kind} IN ('harian', 'mingguan', 'bulanan') AND ${t.amount} IS NOT NULL AND ${t.amount} > 0 AND ${t.percentBp} IS NULL)
    OR (${t.kind} = 'bagi_hasil' AND ${t.amount} IS NULL AND ${t.percentBp} IS NOT NULL AND ${t.percentBp} BETWEEN 1 AND 10000)`),
]);

/** An advance paid to a worker. `balance` falls when a slip takes an instalment and rises again if that slip is cancelled. */
export const advances = pgTable('kasbon', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  workerId: uuid('pekerja_id').notNull(),
  amount: money('jumlah').notNull(),
  balance: money('sisa').notNull(),
  date: date('tanggal').notNull(),
  note: text('catatan'),
  expenseId: uuid('pengeluaran_id'),
  createdBy: uuid('dibuat_oleh').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  unique('kasbon_id_toko').on(t.id, t.storeId),
  foreignKey({ name: 'kasbon_pekerja_fk', columns: [t.workerId, t.storeId], foreignColumns: [workers.id, workers.storeId] }),
  foreignKey({ name: 'kasbon_pengeluaran_fk', columns: [t.expenseId, t.storeId], foreignColumns: [expenses.id, expenses.storeId] }),
  index('kasbon_pekerja_idx').on(t.workerId, t.date),
  check('kasbon_jumlah', sql`${t.amount} > 0`),
  check('kasbon_sisa', sql`${t.balance} BETWEEN 0 AND ${t.amount}`),
]);

/** Written when a slip is paid, with the numbers frozen. The only later change is paid -> cancelled. */
export const payslips = pgTable('slip_gaji', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  workerId: uuid('pekerja_id').notNull(),
  periodStart: date('periode_awal').notNull(),
  periodEnd: date('periode_akhir').notNull(),
  kind: text('jenis', { enum: PAY_KINDS }).notNull(),
  base: money('gaji_pokok').notNull(),
  absenceDeduction: money('potongan_absen').notNull(),
  additions: money('tambahan').notNull(),
  manualDeductions: money('potongan_manual').notNull(),
  advanceDeduction: money('potongan_kasbon').notNull(),
  total: money('total').notNull(),
  daysPresent: integer('hari_hadir').notNull(),
  daysLeave: integer('hari_izin').notNull(),
  daysSick: integer('hari_sakit').notNull(),
  daysAbsent: integer('hari_alpa').notNull(),
  daysScheduled: integer('hari_terjadwal').notNull(),
  daysUnpaid: integer('hari_tidak_dibayar').notNull(),
  status: text('status', { enum: PAYSLIP_STATUSES }).notNull(),
  expenseId: uuid('pengeluaran_id'),
  idempotencyKey: text('idempotency_key').notNull(),
  paidBy: uuid('dibayar_oleh').notNull().references(() => users.id),
  paidAt: at('dibayar_pada').notNull().defaultNow(),
  cancelledBy: uuid('dibatalkan_oleh').references(() => users.id),
  cancelledAt: at('dibatalkan_pada'),
}, (t) => [
  unique('slip_gaji_id_toko').on(t.id, t.storeId),
  unique('slip_gaji_idempotensi').on(t.storeId, t.idempotencyKey),
  foreignKey({ name: 'slip_gaji_pekerja_fk', columns: [t.workerId, t.storeId], foreignColumns: [workers.id, workers.storeId] }),
  foreignKey({ name: 'slip_gaji_pengeluaran_fk', columns: [t.expenseId, t.storeId], foreignColumns: [expenses.id, expenses.storeId] }),
  uniqueIndex('slip_gaji_satu_dibayar').on(t.workerId, t.periodStart).where(sql`${t.status} = 'dibayar'`),
  index('slip_gaji_toko_idx').on(t.storeId, t.periodStart),
  check('slip_gaji_jenis', sql`${t.kind} IN ('harian', 'mingguan', 'bulanan', 'bagi_hasil')`),
  check('slip_gaji_status', sql`${t.status} IN ('dibayar', 'dibatalkan')`),
  check('slip_gaji_periode', sql`${t.periodEnd} >= ${t.periodStart}`),
  check('slip_gaji_angka', sql`${t.base} >= 0 AND ${t.absenceDeduction} >= 0 AND ${t.additions} >= 0 AND ${t.manualDeductions} >= 0 AND ${t.advanceDeduction} >= 0 AND ${t.total} >= 0`),
  check('slip_gaji_batal', sql`(${t.status} = 'dibatalkan') = (${t.cancelledAt} IS NOT NULL AND ${t.cancelledBy} IS NOT NULL)`),
]);

/** The lines a payslip is made of, copied when it is paid. An instalment line points at the advance it reduced. */
export const PAYSLIP_LINE_KINDS_ALL = ['gaji_pokok', 'potongan_absen', 'bonus', 'lembur', 'potongan', 'kasbon'] as const;

export const payslipLines = pgTable('slip_gaji_baris', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  payslipId: uuid('slip_id').notNull(),
  kind: text('jenis', { enum: PAYSLIP_LINE_KINDS_ALL }).notNull(),
  label: text('keterangan').notNull(),
  amount: money('jumlah').notNull(),
  advanceId: uuid('kasbon_id'),
}, (t) => [
  foreignKey({ name: 'slip_gaji_baris_slip_fk', columns: [t.payslipId, t.storeId], foreignColumns: [payslips.id, payslips.storeId] }),
  foreignKey({ name: 'slip_gaji_baris_kasbon_fk', columns: [t.advanceId, t.storeId], foreignColumns: [advances.id, advances.storeId] }),
  index('slip_gaji_baris_slip_idx').on(t.payslipId),
  check('slip_gaji_baris_jenis', sql`${t.kind} IN ('gaji_pokok', 'potongan_absen', 'bonus', 'lembur', 'potongan', 'kasbon')`),
  check('slip_gaji_baris_jumlah', sql`${t.amount} > 0`),
]);

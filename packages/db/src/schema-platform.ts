/** Platform-level tables: blocked numbers, support access, backups, audit log, settings, gateways, webhooks. */
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, integer, jsonb, pgTable, primaryKey, smallint, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, at, createdAt } from './schema-base';
import { auditCategory, auditResult } from './schema-enums';
import { users, stores, bytea } from './schema-accounts';

/** Numbers a store takes no orders from (migration 0034). */
export const blockedNumbers = pgTable('nomor_diblokir', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  phone: text('no_wa').notNull(),
  reason: text('alasan'),
  createdBy: uuid('dibuat_oleh').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [unique('nomor_diblokir_unik').on(t.storeId, t.phone)]);

/** Time-boxed, reasoned admin access to one store's finances. Inserting one is audit-logged. */
export const supportAccessGrants = pgTable('akses_support', {
  id: id(),
  adminUserId: uuid('admin_user_id').notNull().references(() => users.id),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  ticketNumber: text('nomor_tiket').notNull(),
  reason: text('alasan').notNull(),
  expiresAt: at('kedaluwarsa_pada').notNull(),
  createdAt: createdAt(),
}, (t) => [
  check('akses_alasan_diisi', sql`length(trim(${t.ticketNumber})) > 0 AND length(trim(${t.reason})) >= 5`),
  check('akses_maks_8_jam', sql`${t.expiresAt} <= ${t.createdAt} + interval '8 hours'`),
]);

/** The admin's backup menu. The server scripts write the rows (as the owner); the app reads them and adds a request ('diminta'). */
export const databaseBackups = pgTable('cadangan_database', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('jenis', { enum: ['harian', 'manual', 'sebelum_migrasi'] }).notNull(),
  status: text('status', { enum: ['diminta', 'berjalan', 'berhasil', 'gagal'] }).notNull(),
  requestedAt: at('diminta_pada').notNull().defaultNow(),
  requestedBy: uuid('diminta_oleh').references(() => users.id),
  startedAt: at('mulai_pada'),
  finishedAt: at('selesai_pada'),
  sizeBytes: bigint('ukuran_bytes', { mode: 'number' }),
  fileName: text('nama_berkas'),
  error: text('galat'),
  sha256: text('sha256'),
  /** Set by the rotation when it deletes the file; the history row stays. */
  removedAt: at('berkas_dihapus_pada'),
  verifyStatus: text('verifikasi_status', { enum: ['diminta', 'berjalan', 'lolos', 'gagal'] }),
  verifyRequestedBy: uuid('verifikasi_diminta_oleh').references(() => users.id),
  verifyAt: at('verifikasi_pada'),
  verifyNote: text('verifikasi_catatan'),
}, (t) => [
  check('cadangan_database_verifikasi', sql`${t.verifyStatus} IS NULL OR ${t.verifyStatus} IN ('diminta', 'berjalan', 'lolos', 'gagal')`),
  uniqueIndex('cadangan_database_satu_verifikasi').on(sql`(true)`).where(sql`${t.verifyStatus} IN ('diminta', 'berjalan')`),
  check('cadangan_database_jenis', sql`${t.kind} IN ('harian', 'manual', 'sebelum_migrasi')`),
  check('cadangan_database_status', sql`${t.status} IN ('diminta', 'berjalan', 'berhasil', 'gagal')`),
  uniqueIndex('cadangan_database_satu_terbuka').on(sql`(true)`).where(sql`${t.status} IN ('diminta', 'berjalan')`),
  index('cadangan_database_waktu').on(t.requestedAt.desc()),
]);

/** One row (id 1): when and how long the admin's backup menu says to keep backups. The server scripts report back in the last three columns. */
export const backupSettings = pgTable('pengaturan_cadangan', {
  id: smallint('id').primaryKey().default(1),
  enabled: boolean('aktif').notNull().default(true),
  /** Hours of the day, "HH:MM" in WIB (Asia/Jakarta). */
  times: text('jam_jalan').array().notNull().default(sql`'{01:30,11:30,18:30}'`),
  keepAllDays: integer('simpan_semua_hari').notNull().default(3),
  keepDailyDays: integer('simpan_harian_hari').notNull().default(17),
  keepWeeklyDays: integer('simpan_mingguan_hari').notNull().default(73),
  keepLatest: integer('simpan_terbaru').notNull().default(2),
  changedBy: uuid('diubah_oleh').references(() => users.id),
  changedAt: at('diubah_pada'),
  schedulerSeenAt: at('penjadwal_hidup_pada'),
  diskFreeBytes: bigint('ruang_disk_bebas_bytes', { mode: 'number' }),
  databaseSizeBytes: bigint('ukuran_database_bytes', { mode: 'number' }),
});

/** Append-only, kept at least 5 years. */
export const auditLogs = pgTable('audit_log', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  at: at('waktu').notNull().defaultNow(),
  actorUserId: uuid('pelaku_user_id').references(() => users.id),
  actorRole: text('peran_pelaku').notNull(),
  action: text('aksi').notNull(),
  category: auditCategory('kategori').notNull(),
  result: auditResult('hasil').notNull().default('berhasil'),
  storeId: uuid('toko_id').references(() => stores.id),
  objectType: text('objek_tipe'),
  objectId: text('objek_id'),
  reason: text('alasan'),
  ticketNumber: text('nomor_tiket'),
  detail: jsonb('detail'),
}, (t) => [index('audit_toko_idx').on(t.storeId, t.at)]);

/** Platform-wide settings: exactly one row, created by the migration. */
export const platformSettings = pgTable('pengaturan_platform', {
  id: boolean('id').primaryKey().default(true),
  /** WhatsApp number for sign-up and help; shown to everyone. */
  supportPhone: text('no_wa_bantuan'),
  /** What the public footer shows. All optional: the footer falls back to its own words. No personal data: this is public. */
  appName: text('nama_aplikasi'),
  description: text('deskripsi'),
  picEmail: text('email_pic'),
  updatedAt: at('diubah_pada').notNull().defaultNow(),
  updatedBy: uuid('diubah_oleh').references(() => users.id),
}, (t) => [
  check('pengaturan_satu_baris', sql`${t.id}`),
  check('pengaturan_nomor_valid', sql`${t.supportPhone} ~ '^\\+628[0-9]{7,12}$'`),
  check('pengaturan_nama_valid', sql`char_length(${t.appName}) BETWEEN 2 AND 60`),
  check('pengaturan_deskripsi_valid', sql`char_length(${t.description}) BETWEEN 10 AND 200`),
  check('pengaturan_email_valid', sql`${t.picEmail} ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' AND char_length(${t.picEmail}) <= 120`),
]);

/**
 * The WhatsApp gateways the platform can send through, one row per provider; at most one is active (none: the server's own
 * `.env` setting sends). The API key is sealed like a store's (`sealed-key.ts`): the API cannot read it back, only the worker can.
 * The status moves only by a test the worker runs, and any change of address, session or key puts the row back to `belum_diuji`
 * and switches it off, so a gateway is active only after it passed a test with its current settings.
 */
export const waGateways = pgTable('gateway_wa', {
  provider: text('penyedia').primaryKey(),
  active: boolean('aktif').notNull().default(false),
  baseUrl: text('alamat'),
  sessionId: text('session_id'),
  timeoutMs: integer('batas_waktu_ms').notNull().default(15000),
  sealedKey: bytea('kunci_tersegel'),
  keyVersion: integer('versi_kunci'),
  status: text('status').notNull().default('belum_diuji'),
  testedAt: at('diuji_pada'),
  updatedAt: at('diubah_pada').notNull().defaultNow(),
  updatedBy: uuid('diubah_oleh').references(() => users.id),
}, (t) => [
  check('gateway_wa_penyedia', sql`${t.provider} IN ('wazap', 'starsender', 'fonnte', 'watzap', 'cloud_api', 'outbox')`),
  check('gateway_wa_alamat', sql`${t.baseUrl} ~ '^https?://[^[:space:]]{1,190}$'`),
  check('gateway_wa_sesi', sql`${t.sessionId} ~ '^[A-Za-z0-9_-]{1,64}$'`),
  check('gateway_wa_batas_waktu', sql`${t.timeoutMs} BETWEEN 1000 AND 60000`),
  check('gateway_wa_status', sql`${t.status} IN ('belum_diuji', 'terhubung', 'gagal')`),
  check('gateway_wa_kunci_lengkap', sql`(${t.sealedKey} IS NULL) = (${t.keyVersion} IS NULL) AND (${t.keyVersion} IS NULL OR ${t.keyVersion} > 0)`),
  check('gateway_wa_aktif_lengkap', sql`NOT ${t.active} OR ${t.provider} = 'outbox'
    OR (${t.provider} IN ('wazap', 'watzap') AND ${t.baseUrl} IS NOT NULL AND ${t.sessionId} IS NOT NULL AND ${t.sealedKey} IS NOT NULL)
    OR (${t.provider} IN ('starsender', 'fonnte') AND ${t.baseUrl} IS NOT NULL AND ${t.sealedKey} IS NOT NULL)`),
  uniqueIndex('gateway_wa_satu_aktif').on(t.active).where(sql`aktif`),
]);

export const webhookEvents = pgTable('webhook_event', {
  provider: text('penyedia').notNull(),
  eventId: text('event_id').notNull(),
  receivedAt: at('diterima_pada').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.provider, t.eventId] })]);

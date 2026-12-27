/** Users, sessions, admin credentials, markets, stores and their membership, bank, QRIS and WhatsApp settings. */
import { DEFAULT_TIMEZONE, SESSION_END_REASONS, type Permission } from '@bakulanku/shared';
import { sql } from 'drizzle-orm';
import { type AnyPgColumn, bigint, boolean, check, date, index, integer, jsonb, numeric, pgTable, customType, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, money, at, createdAt } from './schema-base';
import { storeRole, storeStatus, goodsCategory, registrationStatus, sessionPolicy } from './schema-enums';

export const users = pgTable('pengguna', {
  id: id(),
  name: text('nama').notNull(),
  phone: text('no_wa').notNull().unique(),
  isPlatformAdmin: boolean('admin_platform').notNull().default(false),
  createdAt: createdAt(),
});

export const sessions = pgTable('sesi', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: at('kedaluwarsa_pada').notNull(),
  revokedAt: at('dicabut_pada'),
  /** When this session passed the admin's second factor (TOTP). */
  totpAt: at('totp_pada'),
  /**
   * The strictest policy of the user when the session was made (W-17, `docs/audit/SESSION-POLICY.md`). Required since
   * migration 0013. Fixed for the life of the session; the app role cannot change it.
   */
  policy: sessionPolicy('kebijakan').notNull(),
  /** Last time the session was seen, for the idle limit. The API moves it at most once a minute. */
  lastActiveAt: at('terakhir_aktif_pada').notNull().defaultNow(),
  /** When the user last proved themselves again for a sensitive action (W-17d). */
  reauthAt: at('reauth_pada'),
  /** HMAC of the id in the device cookie. Never the id itself, never an address. Written once, when the session is made. */
  deviceHash: text('perangkat_hash'),
  /** A short label such as "Chrome di Android", never the raw User-Agent. Written once, when the session is made. */
  deviceLabel: text('perangkat_label'),
  /** Why the session ended: set together with `revokedAt`. */
  revokedReason: text('dicabut_alasan', { enum: SESSION_END_REASONS }),
  createdAt: createdAt(),
}, (t) => [index('sesi_user_idx').on(t.userId), index('sesi_user_perangkat_idx').on(t.userId, t.deviceHash)]);

/** The authenticator key of a platform admin. Only the server command adds or replaces one. */
export const adminTotp = pgTable('admin_totp', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  sealedKey: text('kunci_terenkripsi').notNull(),
  /** The newest time step already used, so a code works once. */
  lastStep: bigint('langkah_terakhir', { mode: 'number' }),
  createdAt: createdAt(),
});

/**
 * Login of a platform admin: e-mail, password and authenticator code (no phone number, no WhatsApp code). Only the SECURITY
 * DEFINER functions of migration 0022 read or write it; the application role has no access to the table itself.
 */
export const adminCredentials = pgTable('admin_kredensial', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  email: text('surel').notNull().unique(),
  passwordHash: text('hash_sandi').notNull(),
  passwordChangedAt: at('sandi_diubah_pada').notNull().defaultNow(),
  failedStreak: integer('gagal_berturut').notNull().default(0),
  lockedUntil: at('terkunci_sampai'),
  createdAt: createdAt(),
}, (t) => [check('admin_surel_kecil', sql`${t.email} = lower(${t.email}) AND ${t.email} LIKE '%_@_%.__%'`)]);

export const markets = pgTable('pasar', {
  id: id(),
  name: text('nama').notNull(),
  city: text('kota').notNull(),
  referralCode: text('kode_referral').unique(),
  createdAt: createdAt(),
});

/** Only publicly shareable facts. Bank details live in `rekening_toko`. */
export const stores = pgTable('toko', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('nama').notNull(),
  marketId: uuid('pasar_id').references(() => markets.id),
  stall: text('los'),
  /** A point on the map (migration 0041), carried over from the application; null when none was given. */
  latitude: numeric('lintang', { precision: 9, scale: 6 }),
  longitude: numeric('bujur', { precision: 9, scale: 6 }),
  /** Delivery (feature "gratis ongkir", migration 0052): off unless the merchant turns it on. */
  deliveryEnabled: boolean('bisa_kirim').notNull().default(false),
  deliveryRadiusKm: numeric('radius_kirim_km', { precision: 5, scale: 2 }),
  deliveryFee: money('biaya_kirim').notNull().default(0),
  goodsCategory: goodsCategory('jenis_dagangan').notNull(),
  status: storeStatus('status').notNull().default('aktif'),
  phone: text('no_wa').notNull(),
  acceptsOnlineOrders: boolean('terima_pesanan_online').notNull().default(true),
  /** Accept orders of packaged goods without the merchant, when stock covers them. */
  autoAccept: boolean('terima_otomatis').notNull().default(false),
  openingHours: jsonb('jam_buka').$type<{ open: string; close: string; days: number[] }>(),
  timezone: text('zona_waktu').notNull().default(DEFAULT_TIMEZONE),
  /** Shown in the public search of stalls (migration 0038); the link works either way. */
  searchable: boolean('tampil_di_pencarian').notNull().default(true),
  /** Empty for a main stall. A further stall of the same owner points at its main stall, whose subscription it shares (feature 6). */
  parentId: uuid('induk_id').references((): AnyPgColumn => stores.id),
  createdAt: createdAt(),
  /** Who turned the store off (migration 0050): the admin, or the system after 90 days with no completed order. Empty while active. */
  deactivatedBy: text('dinonaktifkan_oleh'),
  deactivationReason: text('alasan_nonaktif'),
  deactivatedAt: at('dinonaktifkan_pada'),
  /** Migration 0066: the owner wants a daily WhatsApp note about goods that are empty or low. Off until turned on. */
  lowStockDigest: boolean('ringkasan_stok_wa').notNull().default(false),
  /** The last stall day that note was tried for. Written only by the worker's function. */
  lowStockDigestSentOn: date('ringkasan_stok_terkirim', { mode: 'string' }),
}, (t) => [
  index('toko_pasar_idx').on(t.marketId),
  // No two stalls share a name, whatever the case or spaces (migration 0044).
  uniqueIndex('toko_nama_unik').on(sql`lower(regexp_replace(btrim(${t.name}), '\\s+', ' ', 'g'))`),
  index('toko_induk_idx').on(t.parentId),
  check('toko_induk_bukan_diri', sql`${t.parentId} IS NULL OR ${t.parentId} <> ${t.id}`),
  check('toko_nonaktif_oleh', sql`${t.deactivatedBy} IS NULL OR ${t.deactivatedBy} IN ('admin_platform', 'sistem')`),
]);

export const storeBankAccounts = pgTable('rekening_toko', {
  storeId: uuid('toko_id').primaryKey().references(() => stores.id),
  bankName: text('bank').notNull(),
  accountNumber: text('nomor_rekening').notNull(),
  accountHolder: text('nama_pemilik').notNull(),
  gatewayAccountId: text('akun_gateway_id'),
  updatedAt: at('diubah_pada').notNull().defaultNow(),
});

/** Feature 7 (option A): the store's own static QRIS, shown to buyers who pay by QRIS. The money goes straight to the merchant. */
export const storeQris = pgTable('qris_toko', {
  storeId: uuid('toko_id').primaryKey().references(() => stores.id),
  payload: text('payload').notNull(),
  merchantName: text('nama_merchant').notNull(),
  updatedBy: uuid('diubah_oleh').notNull().references(() => users.id),
  updatedAt: at('diubah_pada').notNull().defaultNow(),
}, (t) => [check('qris_payload_panjang', sql`char_length(${t.payload}) between 40 and 600`)]);

export const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

/**
 * W-07d 3c: the store's own WhatsApp session on the platform's WAZAP server. The API key is sealed (see `sealed-key.ts`):
 * the API holds only the public key and cannot open it. Column grants keep the key and the status out of the API's reach
 * to read; only the worker's functions read the key and set the status.
 */
export const storeWaSettings = pgTable('pengaturan_wa_toko', {
  storeId: uuid('toko_id').primaryKey().references(() => stores.id),
  /** Which gateway the store's own session runs on. Rows from before the choice existed are Wazap. */
  provider: text('penyedia').notNull().default('wazap'),
  /** Wazap only; other gateways have no session. */
  sessionId: text('session_id'),
  /** Settings that are not secret (address, time limit). The key is never in here: it is sealed in `sealedKey`. */
  config: jsonb('konfigurasi').$type<{ baseUrl?: string; timeoutMs?: number }>().notNull().default({}),
  sealedKey: bytea('kunci_tersegel').notNull(),
  keyVersion: integer('versi_kunci').notNull(),
  status: text('status').notNull().default('belum_diuji'),
  testedAt: timestamp('diuji_pada', { withTimezone: true }),
  updatedAt: timestamp('diubah_pada', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('diubah_oleh').references(() => users.id),
}, (t) => [
  check('pengaturan_wa_toko_penyedia', sql`${t.provider} IN ('wazap', 'starsender', 'fonnte', 'watzap')`),
  check('pengaturan_wa_toko_sesi', sql`${t.sessionId} ~ '^[A-Za-z0-9_-]{1,64}$'`),
  check('pengaturan_wa_toko_sesi_wazap', sql`${t.provider} NOT IN ('wazap', 'watzap') OR ${t.sessionId} IS NOT NULL`),
  // Only the two known keys, so a secret cannot be stored here by mistake or on purpose.
  check('pengaturan_wa_toko_konfigurasi', sql`jsonb_typeof(${t.config}) = 'object' AND ${t.config} - ARRAY['baseUrl', 'timeoutMs'] = '{}'::jsonb
    AND (${t.config}->>'baseUrl' IS NULL OR (jsonb_typeof(${t.config}->'baseUrl') = 'string' AND ${t.config}->>'baseUrl' ~ '^https://[a-z0-9.-]{1,150}(/[^[:space:]]{0,150})?$'))
    AND (${t.config}->>'timeoutMs' IS NULL OR (jsonb_typeof(${t.config}->'timeoutMs') = 'number' AND (${t.config}->>'timeoutMs') ~ '^[0-9]{4,5}$'))`),
  check('pengaturan_wa_toko_versi', sql`${t.keyVersion} > 0`),
  check('pengaturan_wa_toko_status', sql`${t.status} IN ('belum_diuji', 'terhubung', 'gagal')`),
]);

export const memberships = pgTable('anggota_toko', {
  userId: uuid('user_id').notNull().references(() => users.id),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  role: storeRole('peran').notNull(),
  grants: jsonb('izin').$type<Partial<Record<Permission, boolean>>>().notNull().default({}),
  /** What the owner typed for an employee. Shown instead of the account's own name, which belongs to that person. */
  displayName: text('nama_tampilan'),
  createdAt: createdAt(),
}, (t) => [
  primaryKey({ columns: [t.storeId, t.userId] }),
  index('anggota_user_idx').on(t.userId),
  // One employee account works in one stall only.
  uniqueIndex('anggota_karyawan_satu').on(t.userId).where(sql`peran = 'karyawan'`),
]);

export const merchantRegistrations = pgTable('pendaftaran_pedagang', {
  id: id(),
  name: text('nama').notNull(),
  phone: text('no_wa').notNull(),
  storeName: text('nama_toko').notNull(),
  /** A listed market, or null when the applicant typed one (then the proposal below is set). Exactly one of the two. */
  marketId: uuid('pasar_id').references(() => markets.id),
  proposedMarketName: text('nama_pasar_usulan'),
  proposedMarketCity: text('kota_pasar_usulan'),
  goodsCategory: goodsCategory('jenis_dagangan').notNull(),
  referralCode: text('kode_referral'),
  /** Evidence (migration 0041): the stall, a point on the map, the type of the one photo of the stall (the file is private) and a hash of the device. */
  stall: text('los'),
  latitude: numeric('lintang', { precision: 9, scale: 6 }),
  longitude: numeric('bujur', { precision: 9, scale: 6 }),
  stallPhotoType: text('foto_lapak_tipe'),
  deviceTrace: text('jejak_perangkat'),
  status: registrationStatus('status').notNull().default('menunggu_otp'),
  otpVerifiedAt: at('otp_terverifikasi_pada'),
  processedBy: uuid('diproses_oleh').references(() => users.id),
  processedAt: at('diproses_pada'),
  rejectionReason: text('alasan_ditolak'),
  storeId: uuid('toko_id').references(() => stores.id),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('pendaftaran_aktif_per_nomor').on(t.phone).where(sql`status = 'menunggu_verifikasi'`),
  check('pendaftaran_pasar', sql`(${t.marketId} IS NOT NULL AND ${t.proposedMarketName} IS NULL AND ${t.proposedMarketCity} IS NULL)
    OR (${t.marketId} IS NULL AND ${t.proposedMarketName} IS NOT NULL AND ${t.proposedMarketCity} IS NOT NULL
      AND char_length(btrim(${t.proposedMarketName})) BETWEEN 2 AND 80
      AND char_length(btrim(${t.proposedMarketCity})) BETWEEN 2 AND 80)`),
]);

/**
 * Table and column names are Indonesian (domain contract); TypeScript names are English.
 * Row-Level Security, grants, triggers and functions live in the SQL migration
 * migrations (`0001_security.sql` onwards). A new table with `toko_id` needs a policy.
 */
import {
  ATTENDANCE_SOURCES, ATTENDANCE_STATUSES, CASH_DIRECTIONS, CASH_SOURCES, DEFAULT_TIMEZONE, EXPENSE_CATEGORIES, GOODS_CATEGORIES, INVOICE_STATUSES, ORDER_PROOF_STATUSES, PLAN_REQUEST_STATUSES,
  ORDER_ACTORS, ORDER_ITEM_STATUSES, ORDER_SOURCES, ORDER_STATUSES, PAYMENT_CHANNELS, PAYMENT_METHODS,
  PAYMENT_STATUSES, PAY_KINDS, PAYSLIP_STATUSES, PLANS, PRODUCT_KINDS, RECEIVABLE_KINDS, REGISTRATION_STATUSES, STOCK_MOVEMENT_KINDS, STORE_ROLES,
  SESSION_END_REASONS, SESSION_POLICIES, STORE_STATUSES, SUBSTITUTE_ANSWERS,
  type Permission,
} from '@bakulanku/shared';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, bigint, boolean, check, date, foreignKey, index, integer, jsonb, numeric, pgEnum, pgSequence, pgTable,
  customType, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

export const storeRole = pgEnum('peran_toko', STORE_ROLES);
export const storeStatus = pgEnum('status_toko', STORE_STATUSES);
export const goodsCategory = pgEnum('jenis_dagangan', GOODS_CATEGORIES);
export const productKind = pgEnum('jenis_produk', PRODUCT_KINDS);
export const orderStatus = pgEnum('status_pesanan', ORDER_STATUSES);
export const orderActor = pgEnum('pelaku_pesanan', ORDER_ACTORS);
export const orderSource = pgEnum('sumber_pesanan', ORDER_SOURCES);
export const orderItemStatus = pgEnum('status_item', ORDER_ITEM_STATUSES);
export const substituteAnswer = pgEnum('persetujuan_pengganti', SUBSTITUTE_ANSWERS);
export const paymentMethod = pgEnum('metode_bayar', PAYMENT_METHODS);
export const paymentChannel = pgEnum('kanal_bayar', PAYMENT_CHANNELS);
export const paymentStatus = pgEnum('status_bayar', PAYMENT_STATUSES);
export const expenseCategory = pgEnum('kategori_pengeluaran', EXPENSE_CATEGORIES);
export const cashDirection = pgEnum('arah_kas', CASH_DIRECTIONS);
export const cashSource = pgEnum('sumber_kas', CASH_SOURCES);
export const receivableKind = pgEnum('jenis_piutang', RECEIVABLE_KINDS);
export const stockMovementKind = pgEnum('jenis_mutasi_stok', STOCK_MOVEMENT_KINDS);
export const plan = pgEnum('paket', PLANS);
export const billingCycle = pgEnum('siklus_tagihan', ['bulanan', 'tahunan']);
export const invoiceStatus = pgEnum('status_tagihan', INVOICE_STATUSES);
export const planRequestStatus = pgEnum('status_permohonan', PLAN_REQUEST_STATUSES);
export const orderProofStatus = pgEnum('status_bukti_pesanan', ORDER_PROOF_STATUSES);
export const registrationStatus = pgEnum('status_pendaftaran', REGISTRATION_STATUSES);
export const auditCategory = pgEnum('kategori_audit', ['akun', 'keuangan', 'akses_support', 'tagihan', 'pengaturan']);
export const auditResult = pgEnum('hasil_audit', ['berhasil', 'ditolak']);
export const sessionPolicy = pgEnum('kebijakan_sesi', SESSION_POLICIES);

const id = () => uuid('id').primaryKey().defaultRandom();
const money = (name: string) => bigint(name, { mode: 'number' });
const quantity = (name: string) => numeric(name, { precision: 10, scale: 3 });
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at('dibuat_pada').notNull().defaultNow();
/** Stock amounts and unit sizes, always in a product's base unit. */
const stockQuantity = (name: string) => numeric(name, { precision: 12, scale: 3 });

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

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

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

/** Merchant-editable. `tobacco` is fixed once created: the app has no right to update it. */
export const categories = pgTable('kategori', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  name: text('nama').notNull(),
  sortOrder: integer('urutan').notNull().default(0),
  tobacco: boolean('tembakau').notNull().default(false),
  createdAt: createdAt(),
}, (t) => [
  unique('kategori_id_toko').on(t.id, t.storeId),
  uniqueIndex('kategori_nama_unik').on(t.storeId, sql`lower(${t.name})`),
  check('kategori_nama_diisi', sql`length(trim(${t.name})) > 0`),
]);

export const products = pgTable('produk', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  name: text('nama').notNull(),
  /** Free text from before CR-01, kept so older code still reads it. Use `categoryId`. */
  legacyCategory: text('kategori'),
  categoryId: uuid('kategori_id'),
  kind: productKind('jenis').notNull(),
  /** Name of the base unit. Stock is counted in it. */
  unit: text('satuan').notNull(),
  barcode: text('barcode'),
  tobacco: boolean('tembakau').notNull().default(false),
  tracksStock: boolean('lacak_stok').notNull().default(false),
  /** Migration 0065: raw material of a recipe. Bought and counted like any product, never sold, and not part of the plan's product limit. */
  isIngredient: boolean('bahan_baku').notNull().default(false),
  /** Migration 0070: optional service duration in hours (1-720) used to estimate ready time for laundry services. */
  serviceDurationHours: integer('estimasi_jam'),
  isActive: boolean('aktif').notNull().default(true),
  inStock: boolean('stok_tersedia').notNull().default(true),
  sortOrder: integer('urutan').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [
  unique('produk_id_toko').on(t.id, t.storeId),
  foreignKey({ name: 'produk_kategori_fk', columns: [t.categoryId, t.storeId], foreignColumns: [categories.id, categories.storeId] }),
  uniqueIndex('produk_barcode_per_toko').on(t.storeId, t.barcode).where(sql`barcode IS NOT NULL`),
  index('produk_toko_idx').on(t.storeId),
  check('produk_satuan_rapi', sql`${t.unit} = lower(trim(${t.unit})) AND length(${t.unit}) BETWEEN 1 AND 20`),
  check('kemasan_lacak_stok', sql`${t.kind} <> 'kemasan' OR ${t.tracksStock}`),
  check('bahan_baku_lacak_stok', sql`NOT ${t.isIngredient} OR ${t.tracksStock}`),
  check('bahan_baku_tembakau', sql`NOT (${t.isIngredient} AND ${t.tobacco})`),
  check('produk_estimasi_jam_range', sql`${t.serviceDurationHours} IS NULL OR ${t.serviceDurationHours} BETWEEN 1 AND 720`),
  check('bahan_baku_tanpa_estimasi', sql`NOT ${t.isIngredient} OR ${t.serviceDurationHours} IS NULL`),
]);

/** Migration 0065: what one base unit of a menu uses of an ingredient, in the ingredient's base unit. Working data: rewritten when the recipe changes. */
export const recipeItems = pgTable('resep_item', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  productId: uuid('produk_id').notNull(),
  ingredientId: uuid('bahan_id').notNull(),
  quantity: stockQuantity('jumlah').notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp('diperbarui_pada', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: 'resep_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  foreignKey({ name: 'resep_bahan_fk', columns: [t.ingredientId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  unique('resep_satu_bahan').on(t.storeId, t.productId, t.ingredientId),
  index('resep_produk_idx').on(t.storeId, t.productId),
  index('resep_bahan_idx').on(t.storeId, t.ingredientId),
  check('resep_beda_produk', sql`${t.productId} <> ${t.ingredientId}`),
  check('resep_jumlah', sql`${t.quantity} > 0`),
]);

/**
 * The photo of a product, at most one. The file itself is on the data disk (`PHOTO_DIR/<toko_id>/<id>.<jpg|webp>`, the name comes
 * from this row, never from the client). A new photo is a new row, so its address changes and a browser never shows the old one.
 */
export const productPhotos = pgTable('produk_foto', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  productId: uuid('produk_id').notNull(),
  contentType: text('tipe').notNull(),
  size: integer('ukuran').notNull(),
  createdBy: uuid('dibuat_oleh').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: 'produk_foto_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  uniqueIndex('produk_foto_satu_per_produk').on(t.productId),
  check('produk_foto_tipe', sql`${t.contentType} IN ('image/jpeg', 'image/webp')`),
  check('produk_foto_ukuran', sql`${t.size} BETWEEN 1 AND 409600`),
]);

/**
 * Units a product is sold in. The database creates and renames the base row from `produk.satuan`.
 * A null price on the base unit means the price comes from `harga_harian`.
 */
export const productUnits = pgTable('produk_satuan', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  productId: uuid('produk_id').notNull(),
  name: text('nama').notNull(),
  /** How many base units this unit holds. */
  content: stockQuantity('isi').notNull(),
  price: money('harga'),
  wholesalePrice: money('harga_grosir'),
  wholesaleMinQuantity: quantity('min_grosir'),
  isBase: boolean('dasar').notNull().default(false),
  isActive: boolean('aktif').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [
  unique('produk_satuan_id_toko').on(t.id, t.storeId),
  unique('produk_satuan_nama').on(t.productId, t.name),
  uniqueIndex('produk_satuan_satu_dasar').on(t.productId).where(sql`dasar`),
  foreignKey({ name: 'produk_satuan_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  check('satuan_nama_rapi', sql`${t.name} = lower(trim(${t.name})) AND length(${t.name}) BETWEEN 1 AND 20`),
  check('satuan_isi_positif', sql`${t.content} > 0`),
  check('satuan_dasar_utuh', sql`NOT ${t.isBase} OR (${t.content} = 1 AND ${t.isActive})`),
  check('satuan_tambahan_berharga', sql`${t.isBase} OR ${t.price} IS NOT NULL`),
  check('satuan_harga_positif', sql`(${t.price} IS NULL OR ${t.price} > 0) AND (${t.wholesalePrice} IS NULL OR ${t.wholesalePrice} > 0)`),
  check('satuan_grosir_lengkap', sql`(${t.wholesalePrice} IS NULL) = (${t.wholesaleMinQuantity} IS NULL)
    AND (${t.wholesaleMinQuantity} IS NULL OR ${t.wholesaleMinQuantity} > 0)`),
]);

export const dailyPrices = pgTable('harga_harian', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  productId: uuid('produk_id').notNull(),
  date: date('tanggal').notNull(),
  price: money('harga').notNull(),
  setBy: uuid('dibuat_oleh').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  unique('harga_per_hari').on(t.productId, t.date),
  foreignKey({ name: 'harga_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  check('harga_positif', sql`${t.price} > 0`),
]);

export const orderNumber = pgSequence('pesanan_nomor_seq', { startWith: 1001 });

export const orders = pgTable('pesanan', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  number: bigint('nomor', { mode: 'number' }).notNull().default(sql`nextval('pesanan_nomor_seq')`),
  /** What the buyer types to follow the order: BK- and six characters. Made by the database, see buat_kode_pesanan. */
  code: text('kode_pesanan').notNull().default(sql`buat_kode_pesanan()`),
  buyerUserId: uuid('pembeli_user_id').references(() => users.id),
  buyerName: text('nama_pembeli').notNull(),
  buyerPhone: text('no_wa_pembeli').notNull(),
  source: orderSource('sumber').notNull(),
  status: orderStatus('status').notNull().default('baru'),
  paymentMethod: paymentMethod('metode_bayar').notNull().default('bayar_saat_ambil'),
  pickupAt: at('waktu_ambil'),
  /** True when the app worked the pickup time out from the service durations; false when the buyer asked for it. */
  pickupAtAuto: boolean('waktu_ambil_otomatis').notNull().default(false),
  /** Migration 0070: optional piece count (e.g. clothing items in a laundry order). */
  itemPieceCount: integer('jumlah_potong'),
  note: text('catatan'),
  estimatedTotal: money('total_perkiraan').notNull(),
  finalTotal: money('total_final'),
  pickupCode: text('kode_ambil'),
  pickupAttempts: integer('percobaan_kode').notNull().default(0),
  /** Delivery (feature "gratis ongkir", migration 0052): default is the buyer picking it up themselves. */
  deliveryMethod: text('metode_kirim').notNull().default('ambil_sendiri'),
  deliveryAddress: text('alamat_kirim'),
  deliveryLatitude: numeric('lintang_kirim', { precision: 9, scale: 6 }),
  deliveryLongitude: numeric('bujur_kirim', { precision: 9, scale: 6 }),
  deliveryDistanceKm: numeric('jarak_kirim_km', { precision: 6, scale: 2 }),
  deliveryFee: money('biaya_kirim').notNull().default(0),
  trackingTokenHash: text('token_lacak_hash').notNull().unique(),
  idempotencyKey: text('idempotency_key'),
  cancelReason: text('alasan_batal'),
  /** Set when the buyer taps "Ya, ini pesanan saya" (or from the start for a known number). Empty: the store may not accept it yet. */
  phoneConfirmedAt: at('nomor_dikonfirmasi_pada'),
  /** The order this one adds to (migration 0035); empty for an order that stands alone. */
  parentOrderId: uuid('induk_pesanan_id'),
  /** The outcome of the last WhatsApp message about this order (migration 0039); empty until one was tried. */
  waMessageStatus: text('pesan_wa_status').$type<'terkirim' | 'gagal'>(),
  waMessageAt: at('pesan_wa_pada'),
  /** The buyer did not come for it; counts toward the rule that asks such a number to pay up front. */
  noShow: boolean('tidak_diambil').notNull().default(false),
  cancelledBy: orderActor('dibatalkan_oleh'),
  createdAt: createdAt(),
  updatedAt: at('diperbarui_pada').notNull().defaultNow(),
  completedAt: at('selesai_pada'),
}, (t) => [
  unique('pesanan_id_toko').on(t.id, t.storeId),
  unique('pesanan_nomor').on(t.number),
  unique('pesanan_kode').on(t.code),
  check('kode_pesanan_bentuk', sql`${t.code} ~ '^BK-[A-HJ-KM-NP-Z2-9]{6}$'`),
  foreignKey({ name: 'pesanan_induk_fk', columns: [t.parentOrderId, t.storeId], foreignColumns: [t.id, t.storeId] }),
  unique('pesanan_idempotensi').on(t.storeId, t.idempotencyKey),
  // A scanned code must identify exactly one waiting order in the store.
  uniqueIndex('pesanan_kode_aktif').on(t.storeId, t.pickupCode).where(sql`status = 'siap_diambil'`),
  index('pesanan_papan_idx').on(t.storeId, t.status, t.createdAt),
  index('pesanan_pembeli_idx').on(t.buyerUserId),
  check('kode_ambil_4_angka', sql`${t.pickupCode} ~ '^[0-9]{4}$'`),
  check('total_tidak_negatif', sql`${t.estimatedTotal} >= 0 AND (${t.finalTotal} IS NULL OR ${t.finalTotal} >= 0)`),
  check('total_final_wajib', sql`${t.status} IN ('baru', 'dibatalkan') OR ${t.finalTotal} IS NOT NULL`),
  check('pesanan_waktu_ambil_otomatis_ada', sql`NOT ${t.pickupAtAuto} OR ${t.pickupAt} IS NOT NULL`),
  check('pesanan_jumlah_potong_range', sql`${t.itemPieceCount} IS NULL OR ${t.itemPieceCount} BETWEEN 1 AND 9999`),
]);

export const orderItems = pgTable('item_pesanan', {
  id: id(),
  orderId: uuid('pesanan_id').notNull(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  productId: uuid('produk_id'),
  productName: text('nama_produk').notNull(),
  unit: text('satuan').notNull(),
  requestedQuantity: quantity('jumlah_diminta').notNull(),
  finalQuantity: quantity('jumlah_final'),
  unitPrice: money('harga_satuan').notNull(),
  estimatedSubtotal: money('subtotal_perkiraan').notNull(),
  finalSubtotal: money('subtotal_final'),
  status: orderItemStatus('status').notNull().default('tersedia'),
  unitId: uuid('produk_satuan_id'),
  /** Base units per sale unit, copied by the database from `produk_satuan` when the line is made. */
  unitContent: stockQuantity('isi_dasar').notNull().default('1'),
  allowSubstitute: boolean('boleh_diganti').notNull().default(false),
  /** Set on a substitute line; the buyer's request stays as it was. */
  replacesItemId: uuid('menggantikan_item_id'),
  approval: substituteAnswer('persetujuan'),
  /** Idempotency key of an item added to an open bill; the same key never adds the line twice. */
  addKey: text('kunci_tambah'),
}, (t) => [
  foreignKey({ name: 'item_satuan_fk', columns: [t.unitId, t.storeId], foreignColumns: [productUnits.id, productUnits.storeId] }),
  foreignKey({ name: 'item_pengganti_fk', columns: [t.replacesItemId, t.storeId], foreignColumns: [t.id, t.storeId] }),
  uniqueIndex('item_satu_pengganti').on(t.replacesItemId).where(sql`menggantikan_item_id IS NOT NULL`),
  check('item_isi_positif', sql`${t.unitContent} > 0`),
  check('pengganti_berpasangan', sql`(${t.replacesItemId} IS NULL) = (${t.approval} IS NULL)`),
  check('pengganti_ditolak_gratis', sql`${t.approval} IS DISTINCT FROM 'ditolak' OR ${t.finalSubtotal} = 0`),
  unique('item_pesanan_id_toko').on(t.id, t.storeId),
  foreignKey({ name: 'item_pesanan_fk', columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  foreignKey({ name: 'item_produk_fk', columns: [t.productId, t.storeId], foreignColumns: [products.id, products.storeId] }),
  index('item_pesanan_idx').on(t.orderId),
  index('item_produk_idx').on(t.productId),
  check('item_jumlah_positif', sql`${t.requestedQuantity} > 0 AND (${t.finalQuantity} IS NULL OR ${t.finalQuantity} >= 0)`),
]);

/** One rating per completed order (migration 0051); the buyer may edit it later. Public, no phone number. */
export const storeReviews = pgTable('ulasan_toko', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  orderId: uuid('pesanan_id').notNull().unique(),
  rating: smallint('rating').notNull(),
  comment: text('komentar'),
  createdAt: createdAt(),
  updatedAt: at('diperbarui_pada').notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: 'ulasan_pesanan_fk', columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  index('ulasan_toko_idx').on(t.storeId),
  check('ulasan_rating_valid', sql`${t.rating} BETWEEN 1 AND 5`),
]);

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

/** Numbers a store takes no orders from (migration 0034). */
export const blockedNumbers = pgTable('nomor_diblokir', {
  id: id(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  phone: text('no_wa').notNull(),
  reason: text('alasan'),
  createdBy: uuid('dibuat_oleh').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [unique('nomor_diblokir_unik').on(t.storeId, t.phone)]);

/**
 * Migration 0033: proof that the buyer paid an order up front (the merchant's own QRIS or account). The buyer adds it by the
 * secret link of the order, the merchant accepts or refuses it. The bytes are on the data disk, named by store and id.
 */
export const orderProofs = pgTable('bukti_bayar_pesanan', {
  id: id(),
  orderId: uuid('pesanan_id').notNull(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  contentType: text('jenis').notNull(),
  size: integer('ukuran').notNull(),
  status: orderProofStatus('status').notNull().default('menunggu'),
  refusalReason: text('alasan_tolak'),
  reviewedBy: uuid('diperiksa_oleh').references(() => users.id),
  reviewedAt: at('diperiksa_pada'),
  createdAt: createdAt(),
}, (t) => [
  foreignKey({ name: 'bukti_pesanan_fk', columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  index('bukti_pesanan_idx').on(t.orderId, t.createdAt),
  check('bukti_pesanan_jenis', sql`${t.contentType} IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')`),
  check('bukti_pesanan_ukuran', sql`${t.size} BETWEEN 1 AND 5242880`),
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

/** Filled by a database trigger only; powers the buyer's status timeline. */
export const orderStatusHistory = pgTable('riwayat_pesanan', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  orderId: uuid('pesanan_id').notNull(),
  storeId: uuid('toko_id').notNull().references(() => stores.id),
  status: orderStatus('status').notNull(),
  changedBy: uuid('diubah_oleh').references(() => users.id),
  at: at('waktu').notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: 'riwayat_pesanan_fk', columns: [t.orderId, t.storeId], foreignColumns: [orders.id, orders.storeId] }),
  index('riwayat_pesanan_idx').on(t.orderId),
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
const PAYSLIP_LINE_KINDS_ALL = ['gaji_pokok', 'potongan_absen', 'bonus', 'lembur', 'potongan', 'kasbon'] as const;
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

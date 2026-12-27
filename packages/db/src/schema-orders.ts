/** Orders, order items, reviews, status history and payment proofs of orders. */
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, foreignKey, index, integer, numeric, pgSequence, pgTable, smallint, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, money, quantity, at, createdAt, stockQuantity } from './schema-base';
import { orderStatus, orderActor, orderSource, orderItemStatus, substituteAnswer, paymentMethod, orderProofStatus } from './schema-enums';
import { users, stores } from './schema-accounts';
import { products, productUnits } from './schema-catalog';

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

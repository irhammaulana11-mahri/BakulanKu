/** Categories, products, recipes, photos, units and daily prices. */
import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, money, quantity, createdAt, stockQuantity } from './schema-base';
import { productKind } from './schema-enums';
import { users, stores } from './schema-accounts';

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

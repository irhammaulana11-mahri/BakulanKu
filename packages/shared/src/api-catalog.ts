/** Categories, units, products, recipes and product photo schemas. */
import { z } from 'zod';
import { PRODUCT_PHOTO_MAX_BYTES, PRODUCT_PHOTO_TYPES } from './constants';
import { rupiahSchema } from './money';
import { PRODUCT_KINDS } from './product';
import { stockBalanceSchema, stockQuantitySchema, unitNameSchema } from './units';
import { id, price, name, positiveQuantity, positiveStock, distinct, list, page } from './api-base';
import { productUnitFields } from './api-storefront';

/* ---------- categories ---------- */
export const categoryName = z.string().trim().min(2).max(40);

export const category = z.object({ id, name: z.string(), sortOrder: z.int(), isTobacco: z.boolean() });

export const categoryList = z.object({ items: z.array(category) });

export const categoryBody = z.strictObject({ name: categoryName });

export const categoryPatchBody = z.strictObject({ name: categoryName, sortOrder: z.int().min(0).max(10_000) }).partial();

/* ---------- products and daily prices ---------- */
export const wholesaleBody = z.strictObject({ price, minQuantity: positiveQuantity });

export const barcode = z.string().trim().min(4).max(64);

export const unitBody = z.strictObject({
  name: unitNameSchema, content: positiveStock, price, wholesale: wholesaleBody.nullable().optional(),
});

export const unitNamesDiffer = (units: readonly { name: string }[] = [], base?: string) =>
  distinct([...(base ? [base] : []), ...units.map((u) => u.name)]);

export const DUPLICATE_UNIT = 'Nama satuan tidak boleh sama';

export const productBody = z.strictObject({
  name,
  categoryId: id.optional(),
  kind: z.enum(PRODUCT_KINDS),
  /** Base unit: the smallest one sold, which stock is counted in. */
  unit: unitNameSchema,
  /** Price of the base unit. For weighed and counted goods it becomes today's price. An ingredient is never sold, so it has none. */
  price: price.optional(),
  wholesale: wholesaleBody.optional(),
  barcode: barcode.optional(),
  /** Always on for packaged goods. */
  tracksStock: z.boolean().optional(),
  /** Raw material of a recipe: kept in stock, never sold, not counted in the plan's product limit. Forces stock tracking on. */
  isIngredient: z.boolean().optional(),
  /** Optional service duration in hours (1-720) for laundry services. */
  serviceDurationHours: z.int().min(1).max(720).nullable().optional(),
  initialStock: stockQuantitySchema.optional(),
  minStock: stockQuantitySchema.optional(),
  /** Bigger units such as renceng, dus or sak. */
  units: z.array(unitBody).max(10).optional(),
})
  .refine((p) => unitNamesDiffer(p.units, p.unit), DUPLICATE_UNIT)
  .refine((p) => p.isIngredient === true || p.price !== undefined, 'Isi harga barang.')
  .refine((p) => p.isIngredient !== true || p.serviceDurationHours == null, 'Bahan baku tidak memiliki durasi layanan.')
  .refine((p) => p.kind !== 'kemasan' || p.tracksStock !== false, 'Barang kemasan wajib dilacak stoknya')
  .refine((p) => p.initialStock === undefined || p.kind === 'kemasan' || p.tracksStock === true,
    'Aktifkan lacak stok sebelum mengisi stok awal');

/** The base unit's name cannot change: stock is counted in it. */
export const productPatchBody = z.strictObject({
  name,
  categoryId: id.nullable(),
  kind: z.enum(PRODUCT_KINDS),
  price,
  wholesale: wholesaleBody.nullable(),
  barcode: barcode.nullable(),
  isActive: z.boolean(),
  inStock: z.boolean(),
  tracksStock: z.boolean(),
  /** Off only while no recipe uses the product; on only while it has no recipe of its own. */
  isIngredient: z.boolean(),
  serviceDurationHours: z.int().min(1).max(720).nullable(),
  minStock: stockQuantitySchema.nullable(),
  /** With `id` changes that unit, without adds one. Units are switched off, never deleted. */
  units: z.array(unitBody.extend({ id: id.optional(), isActive: z.boolean().optional() })).max(10),
})
  .partial()
  .refine((p) => unitNamesDiffer(p.units), DUPLICATE_UNIT)
  .refine((p) => p.kind === undefined || p.price !== undefined, 'Isi harga saat mengganti jenis barang');

/** What the list holds: goods that are sold, raw materials of recipes, or both (stock, purchases and stock-takes want both). */
export const PRODUCT_LIST_TYPES = ['sale', 'ingredient', 'all'] as const;

export const productQuery = z.object({
  categoryId: id.optional(), q: z.string().trim().max(60).optional(), barcode: barcode.optional(),
  type: z.enum(PRODUCT_LIST_TYPES).default('all'), ...page,
});

export const product = z.object({
  id, name: z.string(), categoryId: id.nullable(), kind: z.enum(PRODUCT_KINDS), unit: z.string(),
  barcode: z.string().nullable(), isActive: z.boolean(), inStock: z.boolean(), isTobacco: z.boolean(),
  tracksStock: z.boolean(),
  isIngredient: z.boolean(),
  serviceDurationHours: z.int().min(1).max(720).nullable(),
  /** How many ingredients the recipe of this menu has; 0 for a product without one. */
  recipeCount: z.int().min(0),
  /** The photo's id: part of its address, so a new photo is a new address. Null without a photo. */
  photoId: id.nullable(),
  /** In base units; may be negative. Null if untracked or without `stok.lihat`. */
  stock: stockBalanceSchema.nullable(),
  minStock: stockQuantitySchema.nullable(),
  price: price.nullable(),
  units: z.array(z.object({ ...productUnitFields, price: price.nullable(), isActive: z.boolean() })),
});

export const productList = list(product);

/** The recipe of a menu: what one base unit of it uses of each ingredient, in the ingredient's base unit. */
export const recipeAmount = stockQuantitySchema.refine((value) => Number(value) > 0, 'Takaran harus lebih dari nol.');

export const recipeBody = z.strictObject({
  items: z.array(z.strictObject({ ingredientId: id, quantity: recipeAmount })).max(30)
    .refine((items) => new Set(items.map((item) => item.ingredientId)).size === items.length, 'Satu bahan hanya boleh sekali dalam resep.'),
});

export const recipe = z.object({
  items: z.array(z.object({
    ingredientId: id, ingredientName: z.string(), unit: z.string(), quantity: stockQuantitySchema,
    /** What this amount costs now at the weighted average of the ingredient; null while the ingredient was never bought. */
    cost: rupiahSchema.nullable(),
  })),
  /** The cost of one base unit of the menu; null if any ingredient has no cost yet. */
  estimatedCost: rupiahSchema.nullable(),
});

/** The photo travels as base64 in JSON (about a third larger than the file); the server decodes it and checks the bytes. */
export const productPhotoBody = z.strictObject({
  contentType: z.enum(PRODUCT_PHOTO_TYPES),
  data: z.string().min(100).max(Math.ceil((PRODUCT_PHOTO_MAX_BYTES * 4) / 3) + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Foto tidak terbaca'),
});

export const productPhotoSaved = z.object({ photoId: id });

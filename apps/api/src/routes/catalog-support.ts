/** What the catalog routes share: body types, the checks on a product, recipes and daily prices. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, limitsFor, recipeCost } from '@bakulanku/shared';
import { and, asc, desc, eq, inArray, lt, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { type StoreAccess } from '../guard';
import { trimDecimal } from '../store-time';
import { Refused, type StoreDeps } from './store-scope';

export type ProductBody = z.infer<typeof apiSchema.productBody>;

export type ProductPatch = z.infer<typeof apiSchema.productPatchBody>;

export type Wholesale = { price: number; minQuantity: string } | null | undefined;

export const DAILY_PRICED = ['timbang', 'satuan'] as const;

export type CatalogDeps = StoreDeps;

export const wholesaleColumns = (wholesale: Wholesale) => ({
  wholesalePrice: wholesale?.price ?? null, wholesaleMinQuantity: wholesale?.minQuantity ?? null,
});

/** Takes the store's lock, so two additions cannot both fill the last place. Ingredients are not sold, so they take no place. */
export async function assertRoomForProduct(tx: Transaction, store: StoreAccess, now: Date) {
  const limit = limitsFor(store, now).activeProducts;
  if (limit === null) return;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`produk:${store.storeId}`}, 0))`);
  const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.products)
    .where(and(eq(s.products.storeId, store.storeId), eq(s.products.isActive, true), eq(s.products.isIngredient, false)));
  if (row!.n >= limit) {
    throw new Refused(403, 'batas_paket',
      `Paket Pemula paling banyak ${limit} barang aktif. Nonaktifkan barang yang jarang laku, atau naikkan paket.`);
  }
}

export async function assertCategory(tx: Transaction, storeId: string, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const [found] = await tx.select({ id: s.categories.id }).from(s.categories)
    .where(and(eq(s.categories.id, categoryId), eq(s.categories.storeId, storeId)));
  if (!found) throw new Refused(400, 'kategori_tidak_ada', 'Kategori tidak ditemukan.');
}

export const isTobaccoCategory = async (tx: Transaction, storeId: string, categoryId: string | null | undefined) => {
  if (!categoryId) return false;
  const [found] = await tx.select({ tobacco: s.categories.tobacco }).from(s.categories)
    .where(and(eq(s.categories.id, categoryId), eq(s.categories.storeId, storeId)));
  return found?.tobacco === true;
};

/** Tobacco is sold only at the Kasir, never kept as a raw material (rule 15). */
export async function assertCanBeIngredient(tx: Transaction, storeId: string, categoryId: string | null | undefined, tobacco = false) {
  if (tobacco || await isTobaccoCategory(tx, storeId, categoryId)) {
    throw new Refused(409, 'bahan_bertembakau', 'Rokok dan produk tembakau tidak bisa dijadikan bahan baku.');
  }
}

export const recipeCountOf = async (tx: Transaction, productId: string) =>
  (await tx.select({ n: sql<number>`count(*)::int` }).from(s.recipeItems).where(eq(s.recipeItems.productId, productId)))[0]!.n;

/** The recipe of a menu as the owner sees it: each ingredient with what its amount costs now, and the cost of one unit of the menu. */
export async function recipeOf(tx: Transaction, storeId: string, productId: string) {
  const rows = await tx.select({ item: s.recipeItems, ingredient: s.products, stock: s.productStock }).from(s.recipeItems)
    .innerJoin(s.products, eq(s.products.id, s.recipeItems.ingredientId))
    .innerJoin(s.productStock, eq(s.productStock.productId, s.recipeItems.ingredientId))
    .where(and(eq(s.recipeItems.storeId, storeId), eq(s.recipeItems.productId, productId)))
    .orderBy(asc(s.products.name), asc(s.recipeItems.id));
  const items = rows.map(({ item, ingredient, stock }) => {
    const quantity = trimDecimal(item.quantity);
    const cost = recipeCost([{ quantity, onHand: trimDecimal(stock.onHand), value: stock.value }]);
    return { ingredientId: ingredient.id, ingredientName: ingredient.name, unit: ingredient.unit, quantity, cost };
  });
  const estimatedCost = items.length === 0 ? 0 : items.some((item) => item.cost === null) ? null : items.reduce((sum, item) => sum + item.cost!, 0);
  return { items, estimatedCost };
}

export async function setDailyPrice(tx: Transaction, storeId: string, productId: string, date: string, price: number, userId: string) {
  await tx.insert(s.dailyPrices).values({ storeId, productId, date, price, setBy: userId })
    .onConflictDoUpdate({ target: [s.dailyPrices.productId, s.dailyPrices.date], set: { price, setBy: userId } });
}

export async function dailyPrices(tx: Transaction, storeId: string, date: string) {
  const products = await tx.select().from(s.products).where(and(
    eq(s.products.storeId, storeId), eq(s.products.isActive, true), inArray(s.products.kind, [...DAILY_PRICED])))
    .orderBy(asc(s.products.sortOrder), asc(s.products.name));
  if (products.length === 0) return { date, items: [] };
  const ids = products.map((p) => p.id);
  const latest = (before: typeof lte) => tx.selectDistinctOn([s.dailyPrices.productId], {
    productId: s.dailyPrices.productId, price: s.dailyPrices.price, date: s.dailyPrices.date,
  }).from(s.dailyPrices).where(and(inArray(s.dailyPrices.productId, ids), before(s.dailyPrices.date, date)))
    .orderBy(s.dailyPrices.productId, desc(s.dailyPrices.date));
  const [current, previous] = await Promise.all([latest(lte), latest(lt)]);
  return {
    date,
    items: products.map((p) => {
      const now = current.find((c) => c.productId === p.id);
      return {
        productId: p.id, name: p.name, unit: p.unit, price: now?.price ?? null,
        previousPrice: previous.find((c) => c.productId === p.id)?.price ?? null, checkedToday: now?.date === date,
      };
    }),
  };
}

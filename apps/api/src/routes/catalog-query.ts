/** Reading the product list with its filter. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { hasPermission } from '@bakulanku/shared';
import { and, asc, desc, eq, ilike, inArray, lte, sql } from 'drizzle-orm';
import { type StoreAccess } from '../guard';
import { trimDecimal } from '../store-time';

export interface ProductFilter {
  ids?: string[];
  categoryId?: string;
  q?: string;
  barcode?: string;
  type?: 'sale' | 'ingredient' | 'all';
  offset?: number;
  limit?: number;
}

export async function loadProducts(tx: Transaction, store: StoreAccess, today: string, filter: ProductFilter) {
  const conditions = [eq(s.products.storeId, store.storeId)];
  if (filter.ids) conditions.push(inArray(s.products.id, filter.ids));
  if (filter.categoryId) conditions.push(eq(s.products.categoryId, filter.categoryId));
  if (filter.barcode) conditions.push(eq(s.products.barcode, filter.barcode));
  if (filter.type === 'sale') conditions.push(eq(s.products.isIngredient, false));
  if (filter.type === 'ingredient') conditions.push(eq(s.products.isIngredient, true));
  if (filter.q) conditions.push(ilike(s.products.name, `%${filter.q.replace(/[\\%_]/g, '\\$&')}%`));
  let query = tx.select().from(s.products).where(and(...conditions))
    .orderBy(asc(s.products.sortOrder), asc(s.products.name), asc(s.products.id)).$dynamic();
  if (filter.limit !== undefined) query = query.limit(filter.limit).offset(filter.offset ?? 0);
  const products = await query;
  if (products.length === 0) return [];

  const ids = products.map((p) => p.id);
  const [units, stock, prices, photos, recipeCounts] = await Promise.all([
    tx.select().from(s.productUnits).where(inArray(s.productUnits.productId, ids))
      .orderBy(desc(s.productUnits.isBase), asc(s.productUnits.content), asc(s.productUnits.name)),
    tx.select().from(s.productStock).where(inArray(s.productStock.productId, ids)),
    tx.selectDistinctOn([s.dailyPrices.productId], { productId: s.dailyPrices.productId, price: s.dailyPrices.price })
      .from(s.dailyPrices).where(and(inArray(s.dailyPrices.productId, ids), lte(s.dailyPrices.date, today)))
      .orderBy(s.dailyPrices.productId, desc(s.dailyPrices.date)),
    tx.select({ productId: s.productPhotos.productId, id: s.productPhotos.id }).from(s.productPhotos).where(inArray(s.productPhotos.productId, ids)),
    tx.select({ productId: s.recipeItems.productId, n: sql<number>`count(*)::int` }).from(s.recipeItems)
      .where(inArray(s.recipeItems.productId, ids)).groupBy(s.recipeItems.productId),
  ]);
  const showStock = hasPermission(store, 'stok.lihat');

  return products.map((p) => {
    const own = units.filter((u) => u.productId === p.id);
    const base = own.find((u) => u.isBase);
    const balance = stock.find((b) => b.productId === p.id);
    const dailyPrice = prices.find((d) => d.productId === p.id)?.price ?? null;
    return {
      id: p.id, name: p.name, categoryId: p.categoryId, kind: p.kind, unit: p.unit, barcode: p.barcode,
      isActive: p.isActive, inStock: p.inStock, isTobacco: p.tobacco, tracksStock: p.tracksStock,
      isIngredient: p.isIngredient, serviceDurationHours: p.serviceDurationHours ?? null,
      recipeCount: recipeCounts.find((r) => r.productId === p.id)?.n ?? 0,
      photoId: photos.find((f) => f.productId === p.id)?.id ?? null,
      stock: showStock && p.tracksStock && balance ? trimDecimal(balance.onHand) : null,
      minStock: balance?.minimum ? trimDecimal(balance.minimum) : null,
      price: p.kind === 'kemasan' ? base?.price ?? null : dailyPrice,
      units: own.map((u) => ({
        id: u.id, name: u.name, content: trimDecimal(u.content), isBase: u.isBase, price: u.price, isActive: u.isActive,
        wholesale: u.wholesalePrice !== null && u.wholesaleMinQuantity !== null
          ? { price: u.wholesalePrice, minQuantity: trimDecimal(u.wholesaleMinQuantity) } : null,
      })),
    };
  });
}

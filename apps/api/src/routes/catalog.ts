/** C09: categories, products (kinds, sale units, plan limits) and daily prices. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, hasPermission, limitsFor, recipeCost } from '@bakulanku/shared';
import { and, asc, desc, eq, ilike, inArray, lt, lte, max, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { requireFeature, type StoreAccess } from '../guard';
import { trimDecimal } from '../store-time';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type ProductBody = z.infer<typeof apiSchema.productBody>;
type ProductPatch = z.infer<typeof apiSchema.productPatchBody>;
type Wholesale = { price: number; minQuantity: string } | null | undefined;

const DAILY_PRICED = ['timbang', 'satuan'] as const;

export type CatalogDeps = StoreDeps;

const wholesaleColumns = (wholesale: Wholesale) => ({
  wholesalePrice: wholesale?.price ?? null, wholesaleMinQuantity: wholesale?.minQuantity ?? null,
});

/** Takes the store's lock, so two additions cannot both fill the last place. Ingredients are not sold, so they take no place. */
async function assertRoomForProduct(tx: Transaction, store: StoreAccess, now: Date) {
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

async function assertCategory(tx: Transaction, storeId: string, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const [found] = await tx.select({ id: s.categories.id }).from(s.categories)
    .where(and(eq(s.categories.id, categoryId), eq(s.categories.storeId, storeId)));
  if (!found) throw new Refused(400, 'kategori_tidak_ada', 'Kategori tidak ditemukan.');
}

const isTobaccoCategory = async (tx: Transaction, storeId: string, categoryId: string | null | undefined) => {
  if (!categoryId) return false;
  const [found] = await tx.select({ tobacco: s.categories.tobacco }).from(s.categories)
    .where(and(eq(s.categories.id, categoryId), eq(s.categories.storeId, storeId)));
  return found?.tobacco === true;
};

/** Tobacco is sold only at the Kasir, never kept as a raw material (rule 15). */
async function assertCanBeIngredient(tx: Transaction, storeId: string, categoryId: string | null | undefined, tobacco = false) {
  if (tobacco || await isTobaccoCategory(tx, storeId, categoryId)) {
    throw new Refused(409, 'bahan_bertembakau', 'Rokok dan produk tembakau tidak bisa dijadikan bahan baku.');
  }
}

const recipeCountOf = async (tx: Transaction, productId: string) =>
  (await tx.select({ n: sql<number>`count(*)::int` }).from(s.recipeItems).where(eq(s.recipeItems.productId, productId)))[0]!.n;

/** The recipe of a menu as the owner sees it: each ingredient with what its amount costs now, and the cost of one unit of the menu. */
async function recipeOf(tx: Transaction, storeId: string, productId: string) {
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

async function setDailyPrice(tx: Transaction, storeId: string, productId: string, date: string, price: number, userId: string) {
  await tx.insert(s.dailyPrices).values({ storeId, productId, date, price, setBy: userId })
    .onConflictDoUpdate({ target: [s.dailyPrices.productId, s.dailyPrices.date], set: { price, setBy: userId } });
}

interface ProductFilter {
  ids?: string[];
  categoryId?: string;
  q?: string;
  barcode?: string;
  type?: 'sale' | 'ingredient' | 'all';
  offset?: number;
  limit?: number;
}

async function loadProducts(tx: Transaction, store: StoreAccess, today: string, filter: ProductFilter) {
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

export function catalogHandlers(deps: CatalogDeps): Record<string, Handler> {
  return {
    [`GET ${M}/categories`]: (request, reply) => inStore(deps, request, reply, async (tx) => ({
      items: (await tx.select().from(s.categories).where(eq(s.categories.storeId, context(request).store.storeId))
        .orderBy(asc(s.categories.sortOrder), asc(s.categories.name)))
        .map((c) => ({ id: c.id, name: c.name, sortOrder: c.sortOrder, isTobacco: c.tobacco })),
    })),

    [`POST ${M}/categories`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { name } = request.body as z.infer<typeof apiSchema.categoryBody>;
      const storeId = context(request).store.storeId;
      const [last] = await tx.select({ n: max(s.categories.sortOrder) }).from(s.categories).where(eq(s.categories.storeId, storeId));
      const [row] = await tx.insert(s.categories).values({ storeId, name, sortOrder: (last?.n ?? 0) + 1 }).returning();
      reply.status(201);
      return { id: row!.id, name: row!.name, sortOrder: row!.sortOrder, isTobacco: row!.tobacco };
    }),

    [`PATCH ${M}/categories/:categoryId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { categoryId } = request.params as { categoryId: string };
      const body = request.body as z.infer<typeof apiSchema.categoryPatchBody>;
      const storeId = context(request).store.storeId;
      const where = and(eq(s.categories.id, categoryId), eq(s.categories.storeId, storeId));
      const [row] = Object.keys(body).length > 0
        ? await tx.update(s.categories).set(body).where(where).returning()
        : await tx.select().from(s.categories).where(where);
      if (!row) throw new Refused(404, 'kategori_tidak_ada', 'Kategori tidak ditemukan.');
      return { id: row.id, name: row.name, sortOrder: row.sortOrder, isTobacco: row.tobacco };
    }),

    [`GET ${M}/products`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const query = request.query as z.infer<typeof apiSchema.productQuery>;
      const offset = Math.max(0, Number(query.cursor ?? 0) || 0);
      const items = await loadProducts(tx, context(request).store, today, { ...query, offset, limit: query.limit });
      return { items, nextCursor: items.length === query.limit ? String(offset + query.limit) : null };
    }),

    [`POST ${M}/products`]: async (request, reply) => {
      const body = request.body as ProductBody;
      if (body.units?.length && !requireFeature(request, reply, 'multi_unit', deps.now())) return reply;
      if ((body.wholesale || body.units?.some((u) => u.wholesale)) && !requireFeature(request, reply, 'wholesale_price', deps.now())) return reply;

      return inStore(deps, request, reply, async (tx, today) => {
        const { store, userId } = context(request);
        const isIngredient = body.isIngredient === true;
        if (!isIngredient) await assertRoomForProduct(tx, store, deps.now());
        await assertCategory(tx, store.storeId, body.categoryId);
        if (isIngredient) await assertCanBeIngredient(tx, store.storeId, body.categoryId);
        const [product] = await tx.insert(s.products).values({
          storeId: store.storeId, name: body.name, categoryId: body.categoryId, kind: body.kind, unit: body.unit,
          barcode: body.barcode, tracksStock: isIngredient || body.kind === 'kemasan' || body.tracksStock === true, isIngredient,
          serviceDurationHours: isIngredient ? null : (body.serviceDurationHours ?? null),
        }).returning();
        const productId = product!.id;
        // An ingredient is never sold, so it has no price.
        const price = isIngredient ? undefined : body.price;
        await tx.update(s.productUnits)
          .set({ price: body.kind === 'kemasan' && price !== undefined ? price : null, ...wholesaleColumns(body.wholesale) })
          .where(and(eq(s.productUnits.productId, productId), eq(s.productUnits.isBase, true)));
        if (body.kind !== 'kemasan' && price !== undefined) await setDailyPrice(tx, store.storeId, productId, today, price, userId);
        for (const unit of body.units ?? []) {
          await tx.insert(s.productUnits).values({
            storeId: store.storeId, productId, name: unit.name, content: unit.content, price: unit.price,
            ...wholesaleColumns(unit.wholesale),
          });
        }
        if (body.minStock !== undefined) {
          await tx.update(s.productStock).set({ minimum: body.minStock }).where(eq(s.productStock.productId, productId));
        }
        if (body.initialStock && Number(body.initialStock) > 0) {
          await tx.insert(s.stockMovements).values({
            storeId: store.storeId, productId, kind: 'masuk', quantity: body.initialStock, reason: 'Stok awal', recordedBy: userId,
          });
        }
        reply.status(201);
        return (await loadProducts(tx, store, today, { ids: [productId] }))[0];
      });
    },

    [`PATCH ${M}/products/:productId`]: async (request, reply) => {
      const body = request.body as ProductPatch;
      const { productId } = request.params as { productId: string };
      // Switching a unit off is allowed on any plan: a downgraded store keeps its data.
      const growsUnits = body.units?.some((u) => !(u.id && u.isActive === false));
      if (growsUnits && !requireFeature(request, reply, 'multi_unit', deps.now())) return reply;
      if ((body.wholesale || body.units?.some((u) => u.wholesale)) && !requireFeature(request, reply, 'wholesale_price', deps.now())) return reply;

      return inStore(deps, request, reply, async (tx, today) => {
        const { store, userId } = context(request);
        const [current] = await tx.select().from(s.products)
          .where(and(eq(s.products.id, productId), eq(s.products.storeId, store.storeId))).for('update');
        if (!current) throw new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');
        await assertCategory(tx, store.storeId, body.categoryId);

        const isIngredient = body.isIngredient ?? current.isIngredient;
        if (isIngredient) {
          await assertCanBeIngredient(tx, store.storeId, body.categoryId !== undefined ? body.categoryId : current.categoryId, current.tobacco);
        }
        if (body.isIngredient === true && !current.isIngredient && await recipeCountOf(tx, productId) > 0) {
          throw new Refused(409, 'bahan_punya_resep', 'Menu yang punya resep tidak bisa dijadikan bahan baku. Kosongkan resepnya dulu.');
        }
        if (body.isIngredient === false && current.isIngredient) {
          const [used] = await tx.select({ id: s.recipeItems.id }).from(s.recipeItems).where(eq(s.recipeItems.ingredientId, productId)).limit(1);
          if (used) throw new Refused(409, 'bahan_dipakai_resep', 'Bahan ini masih dipakai di resep sebuah menu. Lepaskan dari resepnya dulu.');
        }
        // An ingredient counts toward the limit only once it is sold; it takes a place when it stops being one while active, or is switched on.
        const takesPlace = !isIngredient && (current.isIngredient || (body.isActive === true && !current.isActive));
        if (takesPlace && (body.isActive ?? current.isActive)) await assertRoomForProduct(tx, store, deps.now());

        const kind = body.kind ?? current.kind;
        const tracksStock = isIngredient || (body.tracksStock ?? (kind === 'kemasan' ? true : current.tracksStock));
        if (tracksStock && !current.tracksStock && await recipeCountOf(tx, productId) > 0) {
          throw new Refused(409, 'menu_punya_resep', 'Menu yang punya resep tidak melacak stoknya sendiri: stok bahannya yang berkurang.');
        }
        if (isIngredient && body.serviceDurationHours != null) {
          throw new Refused(400, 'bahan_baku_tanpa_estimasi', 'Bahan baku tidak memiliki durasi layanan.');
        }
        const serviceDurationHours = isIngredient
          ? null
          : body.serviceDurationHours !== undefined
            ? body.serviceDurationHours
            : current.serviceDurationHours;
        await tx.update(s.products).set({
          name: body.name, categoryId: body.categoryId, kind, barcode: body.barcode, isActive: body.isActive,
          inStock: body.inStock, tracksStock, isIngredient, serviceDurationHours,
        }).where(eq(s.products.id, productId));

        const baseUnit = and(eq(s.productUnits.productId, productId), eq(s.productUnits.isBase, true));
        if (body.price !== undefined) {
          await tx.update(s.productUnits).set({ price: kind === 'kemasan' ? body.price : null }).where(baseUnit);
          if (kind !== 'kemasan') await setDailyPrice(tx, store.storeId, productId, today, body.price, userId);
        }
        if (body.wholesale !== undefined) await tx.update(s.productUnits).set(wholesaleColumns(body.wholesale)).where(baseUnit);
        if (body.minStock !== undefined) {
          await tx.update(s.productStock).set({ minimum: body.minStock }).where(eq(s.productStock.productId, productId));
        }
        for (const unit of body.units ?? []) {
          const values = {
            name: unit.name, content: unit.content, price: unit.price, isActive: unit.isActive,
            ...(unit.wholesale !== undefined && wholesaleColumns(unit.wholesale)),
          };
          if (!unit.id) {
            await tx.insert(s.productUnits).values({ storeId: store.storeId, productId, ...values });
            continue;
          }
          const [existing] = await tx.select().from(s.productUnits)
            .where(and(eq(s.productUnits.id, unit.id), eq(s.productUnits.productId, productId)));
          if (!existing) throw new Refused(404, 'satuan_tidak_ada', 'Satuan tidak ditemukan pada barang ini.');
          if (existing.isBase) {
            throw new Refused(400, 'satuan_dasar', 'Satuan dasar diubah lewat harga barang, bukan lewat daftar satuan.');
          }
          await tx.update(s.productUnits).set(values).where(eq(s.productUnits.id, unit.id));
        }
        return (await loadProducts(tx, store, today, { ids: [productId] }))[0];
      });
    },

    [`GET ${M}/products/:productId/recipe`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { productId } = request.params as { productId: string };
      const { store } = context(request);
      const [menu] = await tx.select({ id: s.products.id }).from(s.products).where(and(eq(s.products.id, productId), eq(s.products.storeId, store.storeId)));
      if (!menu) throw new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');
      return recipeOf(tx, store.storeId, productId);
    }),

    [`PUT ${M}/products/:productId/recipe`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { productId } = request.params as { productId: string };
      const { items } = request.body as z.infer<typeof apiSchema.recipeBody>;
      const { store } = context(request);
      const [menu] = await tx.select().from(s.products)
        .where(and(eq(s.products.id, productId), eq(s.products.storeId, store.storeId))).for('update');
      if (!menu) throw new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');
      if (menu.isIngredient) throw new Refused(409, 'menu_bahan_baku', 'Bahan baku tidak punya resep. Pilih menu yang dijual.');
      if (items.length > 0) {
        if (menu.tobacco) throw new Refused(400, 'menu_tembakau', 'Rokok dan produk tembakau tidak punya resep.');
        if (menu.tracksStock) throw new Refused(409, 'menu_lacak_stok', 'Menu yang punya resep tidak melacak stoknya sendiri. Matikan Lacak stok pada menu ini dulu.');
        const found = await tx.select({ id: s.products.id, isIngredient: s.products.isIngredient }).from(s.products)
          .where(and(eq(s.products.storeId, store.storeId), inArray(s.products.id, items.map((item) => item.ingredientId))));
        if (found.length !== items.length) throw new Refused(404, 'bahan_tidak_ada', 'Ada bahan yang tidak ditemukan di toko ini.');
        if (found.some((row) => !row.isIngredient)) throw new Refused(409, 'bukan_bahan', 'Hanya bahan baku yang bisa dipakai di resep. Tandai barangnya sebagai bahan baku dulu.');
      }
      await tx.delete(s.recipeItems).where(and(eq(s.recipeItems.storeId, store.storeId), eq(s.recipeItems.productId, productId)));
      if (items.length > 0) {
        await tx.insert(s.recipeItems).values(items.map((item) => ({ storeId: store.storeId, productId, ingredientId: item.ingredientId, quantity: item.quantity })));
      }
      return recipeOf(tx, store.storeId, productId);
    }),

    [`GET ${M}/daily-prices`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const date = (request.query as { date?: string }).date ?? today;
      return dailyPrices(tx, context(request).store.storeId, date);
    }),

    [`PUT ${M}/daily-prices`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { items } = request.body as z.infer<typeof apiSchema.dailyPriceBody>;
      const { store, userId } = context(request);
      const ids = [...new Set(items.map((i) => i.productId))];
      const priced = await tx.select({ id: s.products.id }).from(s.products).where(and(
        inArray(s.products.id, ids), eq(s.products.storeId, store.storeId), inArray(s.products.kind, [...DAILY_PRICED])));
      if (priced.length !== ids.length) {
        throw new Refused(400, 'bukan_harga_harian', 'Ada barang yang harganya bukan harga harian, atau bukan barang toko Anda.');
      }
      for (const item of items) await setDailyPrice(tx, store.storeId, item.productId, today, item.price, userId);
      return dailyPrices(tx, store.storeId, today);
    }),
  };
}

async function dailyPrices(tx: Transaction, storeId: string, date: string) {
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


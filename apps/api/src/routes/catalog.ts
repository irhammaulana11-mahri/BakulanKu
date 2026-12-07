/** C09: categories, products (kinds, sale units, plan limits) and daily prices. */
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { apiSchema, hasPermission, limitsFor } from '@bakulanku/shared';
import { and, asc, desc, eq, ilike, inArray, lt, lte, max, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { refusalFor } from '../db-errors';
import { requireFeature, type StoreAccess } from '../guard';
import { todayIn, trimDecimal } from '../store-time';
import type { Handler } from './auth';
import { fail } from './errors';

type ProductBody = z.infer<typeof apiSchema.productBody>;
type ProductPatch = z.infer<typeof apiSchema.productPatchBody>;
type Wholesale = { price: number; minQuantity: string } | null | undefined;

/** Thrown inside a transaction to roll it back and answer with this refusal. */
class Refused extends Error {
  constructor(readonly status: number, readonly code: string, readonly answer: string) {
    super(code);
  }
}

const M = '/v1/merchant/stores/:storeId';
const DAILY_PRICED = ['timbang', 'satuan'] as const;

export interface CatalogDeps {
  db: Database;
  now: () => Date;
}

function context(request: FastifyRequest) {
  const store = request.store as StoreAccess;
  return { store, userId: request.session!.user.id, db: { userId: request.session!.user.id, storeId: store.storeId } };
}

async function storeToday(tx: Transaction, storeId: string, now: Date) {
  const [store] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, storeId));
  return todayIn(store!.timezone, now);
}

const wholesaleColumns = (wholesale: Wholesale) => ({
  wholesalePrice: wholesale?.price ?? null, wholesaleMinQuantity: wholesale?.minQuantity ?? null,
});

/** Takes the store's lock, so two additions cannot both fill the last place. */
async function assertRoomForProduct(tx: Transaction, store: StoreAccess) {
  const limit = limitsFor(store).activeProducts;
  if (limit === null) return;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`produk:${store.storeId}`}, 0))`);
  const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.products)
    .where(and(eq(s.products.storeId, store.storeId), eq(s.products.isActive, true)));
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

async function setDailyPrice(tx: Transaction, storeId: string, productId: string, date: string, price: number, userId: string) {
  await tx.insert(s.dailyPrices).values({ storeId, productId, date, price, setBy: userId })
    .onConflictDoUpdate({ target: [s.dailyPrices.productId, s.dailyPrices.date], set: { price, setBy: userId } });
}

interface ProductFilter {
  ids?: string[];
  categoryId?: string;
  q?: string;
  barcode?: string;
  offset?: number;
  limit?: number;
}

async function loadProducts(tx: Transaction, store: StoreAccess, today: string, filter: ProductFilter) {
  const conditions = [eq(s.products.storeId, store.storeId)];
  if (filter.ids) conditions.push(inArray(s.products.id, filter.ids));
  if (filter.categoryId) conditions.push(eq(s.products.categoryId, filter.categoryId));
  if (filter.barcode) conditions.push(eq(s.products.barcode, filter.barcode));
  if (filter.q) conditions.push(ilike(s.products.name, `%${filter.q.replace(/[\\%_]/g, '\\$&')}%`));
  let query = tx.select().from(s.products).where(and(...conditions))
    .orderBy(asc(s.products.sortOrder), asc(s.products.name), asc(s.products.id)).$dynamic();
  if (filter.limit !== undefined) query = query.limit(filter.limit).offset(filter.offset ?? 0);
  const products = await query;
  if (products.length === 0) return [];

  const ids = products.map((p) => p.id);
  const [units, stock, prices] = await Promise.all([
    tx.select().from(s.productUnits).where(inArray(s.productUnits.productId, ids))
      .orderBy(desc(s.productUnits.isBase), asc(s.productUnits.content), asc(s.productUnits.name)),
    tx.select().from(s.productStock).where(inArray(s.productStock.productId, ids)),
    tx.selectDistinctOn([s.dailyPrices.productId], { productId: s.dailyPrices.productId, price: s.dailyPrices.price })
      .from(s.dailyPrices).where(and(inArray(s.dailyPrices.productId, ids), lte(s.dailyPrices.date, today)))
      .orderBy(s.dailyPrices.productId, desc(s.dailyPrices.date)),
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

/** Runs `work` in the store's context and turns refusals, from us or the database, into answers. */
async function inStore<T>(deps: CatalogDeps, request: FastifyRequest, reply: FastifyReply,
  work: (tx: Transaction, today: string) => Promise<T>) {
  const { db } = context(request);
  try {
    return await withContext(deps.db, db, async (tx) => work(tx, await storeToday(tx, db.storeId, deps.now())));
  } catch (error) {
    if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
    const refusal = refusalFor(error);
    if (refusal) return fail(reply, refusal.status, refusal.code, refusal.message);
    throw error;
  }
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
      if (body.units?.length && !requireFeature(request, reply, 'multi_unit')) return reply;
      if ((body.wholesale || body.units?.some((u) => u.wholesale)) && !requireFeature(request, reply, 'wholesale_price')) return reply;

      return inStore(deps, request, reply, async (tx, today) => {
        const { store, userId } = context(request);
        await assertRoomForProduct(tx, store);
        await assertCategory(tx, store.storeId, body.categoryId);
        const [product] = await tx.insert(s.products).values({
          storeId: store.storeId, name: body.name, categoryId: body.categoryId, kind: body.kind, unit: body.unit,
          barcode: body.barcode, tracksStock: body.kind === 'kemasan' || body.tracksStock === true,
        }).returning();
        const productId = product!.id;
        await tx.update(s.productUnits)
          .set({ price: body.kind === 'kemasan' ? body.price : null, ...wholesaleColumns(body.wholesale) })
          .where(and(eq(s.productUnits.productId, productId), eq(s.productUnits.isBase, true)));
        if (body.kind !== 'kemasan') await setDailyPrice(tx, store.storeId, productId, today, body.price, userId);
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
      if (growsUnits && !requireFeature(request, reply, 'multi_unit')) return reply;
      if ((body.wholesale || body.units?.some((u) => u.wholesale)) && !requireFeature(request, reply, 'wholesale_price')) return reply;

      return inStore(deps, request, reply, async (tx, today) => {
        const { store, userId } = context(request);
        const [current] = await tx.select().from(s.products)
          .where(and(eq(s.products.id, productId), eq(s.products.storeId, store.storeId))).for('update');
        if (!current) throw new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');
        if (body.isActive === true && !current.isActive) await assertRoomForProduct(tx, store);
        await assertCategory(tx, store.storeId, body.categoryId);

        const kind = body.kind ?? current.kind;
        const tracksStock = body.tracksStock ?? (kind === 'kemasan' ? true : current.tracksStock);
        await tx.update(s.products).set({
          name: body.name, categoryId: body.categoryId, kind, barcode: body.barcode, isActive: body.isActive,
          inStock: body.inStock, tracksStock,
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
        throw new Refused(400, 'bukan_harga_harian', 'Ada barang yang harganya bukan harga harian, atau bukan barang tokomu.');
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


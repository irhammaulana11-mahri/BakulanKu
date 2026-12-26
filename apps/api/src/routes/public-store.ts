/**
 * C11 + T15: the public store page and catalogue.
 * Always read with an empty database context, so a signed-in owner sees exactly what buyers see:
 * no tobacco, no inactive goods, no stock figures or cost (the policies and the explicit filters below agree).
 */
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, ilike, inArray, lte, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { isOpenAt, todayIn, trimDecimal } from '../store-time';
import type { Handler } from './auth';
import { fail } from './errors';
import type { PhotoStorage } from '../photo-storage';
import { publicPhotoHandler } from './product-photos';

export interface PublicStoreDeps {
  db: Database;
  now: () => Date;
  photos?: PhotoStorage;
}

const ANONYMOUS = {};
const SEARCH_PAGE = 20;
const notFound = 'Toko tidak ditemukan atau sedang tidak aktif.';

async function findStore(tx: Transaction, slug: string) {
  const [store] = await tx.select({
    id: s.stores.id, slug: s.stores.slug, name: s.stores.name, stall: s.stores.stall, phone: s.stores.phone,
    openingHours: s.stores.openingHours, acceptsOnlineOrders: s.stores.acceptsOnlineOrders,
    timezone: s.stores.timezone, marketName: s.markets.name,
    deliveryEnabled: s.stores.deliveryEnabled, deliveryRadiusKm: s.stores.deliveryRadiusKm, deliveryFee: s.stores.deliveryFee,
    latitude: s.stores.latitude, longitude: s.stores.longitude, goodsCategory: s.stores.goodsCategory,
  }).from(s.stores).leftJoin(s.markets, eq(s.markets.id, s.stores.marketId))
    .where(and(eq(s.stores.slug, slug), eq(s.stores.status, 'aktif')));
  return store ?? null;
}

/** The base unit of weighed and counted goods is priced daily; every other unit carries its own price. */
const dailyPriced = (unitIsBase: SQL | typeof s.productUnits.isBase) =>
  sql`(${unitIsBase} and ${s.products.kind} in ('timbang', 'satuan'))`;

/** Listed: active, not tobacco, and at least one active unit with a price today. */
function listed(storeId: string, today: string) {
  return and(
    eq(s.products.storeId, storeId), eq(s.products.isActive, true), eq(s.products.tobacco, false), eq(s.products.isIngredient, false),
    sql`exists (select 1 from ${s.productUnits} u where u.produk_id = ${s.products.id} and u.aktif and (
      (${dailyPriced(sql`u.dasar`)} and exists (
        select 1 from ${s.dailyPrices} d where d.produk_id = ${s.products.id} and d.tanggal <= ${today}))
      or (not ${dailyPriced(sql`u.dasar`)} and u.harga is not null)))`,
  );
}

export function publicStoreHandlers(deps: PublicStoreDeps): Record<string, Handler> {
  const read = <T>(work: (tx: Transaction) => Promise<T>) => withContext(deps.db, ANONYMOUS, work);

  return {
    // Public search of stalls: only active stalls that did not turn it off, and nothing private in the answer.
    'GET /v1/search/stores': async (request) => {
      const query = request.query as z.infer<typeof apiSchema.storeSearchQuery>;
      const now = deps.now();
      const offset = Math.max(0, Number(query.cursor ?? 0) || 0);
      const { rows, coords } = await read(async (tx) => {
        const found = (await tx.execute<{
          slug: string; nama: string; los: string | null; nama_pasar: string | null; kota: string | null;
          jam_buka: { open: string; close: string; days: number[] } | null; zona_waktu: string; terima_pesanan_online: boolean; kategori: string[];
          rating_rata: string | null; jumlah_rating: number;
        }>(sql`select * from cari_lapak(${query.q ?? ''}, ${query.marketId ?? null}, ${SEARCH_PAGE + 1}, ${offset}, ${now.toISOString()}::timestamptz,
          ${query.latitude ?? null}::float8, ${query.longitude ?? null}::float8, ${query.radiusKm ?? null}::float8)`)).rows;
        const slugs = found.slice(0, SEARCH_PAGE).map((r) => r.slug);
        const coordRows = slugs.length > 0
          ? await tx.select({
              slug: s.stores.slug, latitude: s.stores.latitude, longitude: s.stores.longitude,
              deliveryEnabled: s.stores.deliveryEnabled, deliveryRadiusKm: s.stores.deliveryRadiusKm, deliveryFee: s.stores.deliveryFee,
            }).from(s.stores).where(and(inArray(s.stores.slug, slugs), eq(s.stores.status, 'aktif')))
          : [];
        return {
          rows: found,
          coords: new Map(coordRows.map((c) => [c.slug, c])),
        };
      });
      return {
        items: rows.slice(0, SEARCH_PAGE).map((r) => {
          const coord = coords.get(r.slug);
          return {
            slug: r.slug, name: r.nama, stall: r.los, marketName: r.nama_pasar, city: r.kota,
            latitude: coord?.latitude != null ? Number(coord.latitude) : null,
            longitude: coord?.longitude != null ? Number(coord.longitude) : null,
            isOpen: isOpenAt(r.jam_buka, r.zona_waktu, now), isAcceptingOrders: r.terima_pesanan_online, categories: r.kategori,
            rating: { average: r.rating_rata != null ? Number(r.rating_rata) : null, count: r.jumlah_rating },
            delivery: {
              enabled: coord?.deliveryEnabled ?? false,
              radiusKm: coord?.deliveryRadiusKm != null ? Number(coord.deliveryRadiusKm) : null,
              fee: coord?.deliveryFee ?? 0,
            },
          };
        }),
        nextCursor: rows.length > SEARCH_PAGE ? String(offset + SEARCH_PAGE) : null,
      };
    },

    'GET /v1/stores/:slug': async (request, reply) => {
      const { slug } = request.params as { slug: string };
      const found = await read(async (tx) => {
        const row = await findStore(tx, slug);
        if (!row) return null;
        const ok = (await tx.execute<{ ok: boolean }>(sql`select toko_bisa_bayar_di_muka(${row.id}) as ok`)).rows[0]?.ok === true;
        const rating = (await tx.execute<{ rata: string | null; jumlah: number }>(sql`select * from ringkasan_ulasan_toko(${row.id})`)).rows[0];
        return { row, ok, rating };
      });
      if (!found) return fail(reply, 404, 'toko_tidak_ditemukan', notFound);
      const { row: store, ok: acceptsPrepay, rating } = found;
      return {
        id: store.id, slug: store.slug, name: store.name, stall: store.stall, marketName: store.marketName,
        phone: store.phone, openingHours: store.openingHours, goodsCategory: store.goodsCategory,
        // The monthly order limit of the plan is checked when the order is placed (T17/T18).
        isAcceptingOrders: store.acceptsOnlineOrders, acceptsPrepay,
        rating: { average: rating?.rata != null ? Number(rating.rata) : null, count: rating?.jumlah ?? 0 },
        delivery: { enabled: store.deliveryEnabled, radiusKm: store.deliveryRadiusKm === null ? null : Number(store.deliveryRadiusKm), fee: store.deliveryFee },
        // The point is public only for a store that delivers (the buyer's fee preview needs it; delivery is only ever on for a
        // vouched store). Otherwise it stays private, as before: a stall run from home is not put on the map by its own page.
        latitude: store.deliveryEnabled && store.latitude !== null ? Number(store.latitude) : null,
        longitude: store.deliveryEnabled && store.longitude !== null ? Number(store.longitude) : null,
      };
    },

    'GET /v1/stores/:slug/products/:productId/photo/:photoId': publicPhotoHandler(deps),

    'GET /v1/stores/:slug/reviews': async (request, reply) => {
      const { slug } = request.params as { slug: string };
      const query = request.query as z.infer<typeof apiSchema.storeReviewQuery>;
      const result = await read(async (tx) => {
        const store = await findStore(tx, slug);
        if (!store) return null;
        const offset = Math.max(0, Number(query.cursor ?? 0) || 0);
        // `pesanan` (for the buyer's name) is not visible to an anonymous reader under RLS, so this reads through a
        // narrow SECURITY DEFINER function (migration 0051) instead of joining the table directly.
        const rows = (await tx.execute<{
          id: string; rating: number; komentar: string | null; nama_pembeli: string; dibuat_pada: string;
        }>(sql`select * from ulasan_toko_publik(${store.id}, ${query.limit + 1}, ${offset})`)).rows;
        return { rows, offset };
      });
      if (!result) return fail(reply, 404, 'toko_tidak_ditemukan', notFound);
      const page = result.rows.slice(0, query.limit);
      return {
        items: page.map((r) => ({
          id: r.id, rating: r.rating, comment: r.komentar, buyerName: r.nama_pembeli, createdAt: new Date(r.dibuat_pada).toISOString(),
        })),
        nextCursor: result.rows.length > query.limit ? String(result.offset + query.limit) : null,
      };
    },

    'GET /v1/stores/:slug/products': async (request, reply) => {
      const { slug } = request.params as { slug: string };
      const query = request.query as z.infer<typeof apiSchema.catalogQuery>;
      const result = await read(async (tx) => {
        const store = await findStore(tx, slug);
        if (!store) return null;
        const today = todayIn(store.timezone, deps.now());
        const where = listed(store.id, today);
        const offset = Math.max(0, Number(query.cursor ?? 0) || 0);

        const filters = [where];
        if (query.categoryId) filters.push(eq(s.products.categoryId, query.categoryId));
        if (query.q) filters.push(ilike(s.products.name, `%${query.q.replace(/[\\%_]/g, '\\$&')}%`));
        const products = await tx.select({
          id: s.products.id, name: s.products.name, categoryId: s.products.categoryId, kind: s.products.kind,
          serviceDurationHours: s.products.serviceDurationHours,
        }).from(s.products).where(and(...filters))
          .orderBy(asc(s.products.sortOrder), asc(s.products.name), asc(s.products.id))
          .limit(query.limit).offset(offset);

        const categories = await tx.select({ id: s.categories.id, name: s.categories.name }).from(s.categories)
          .where(and(eq(s.categories.storeId, store.id), eq(s.categories.tobacco, false), sql`exists (
            select 1 from ${s.products} where ${s.products.categoryId} = ${s.categories.id} and ${where})`))
          .orderBy(asc(s.categories.sortOrder), asc(s.categories.name));

        if (products.length === 0) return { categories, items: [], nextCursor: null };
        const ids = products.map((p) => p.id);
        const [units, prices, availability, photos] = await Promise.all([
          tx.select().from(s.productUnits)
            .where(and(inArray(s.productUnits.productId, ids), eq(s.productUnits.isActive, true)))
            .orderBy(desc(s.productUnits.isBase), asc(s.productUnits.content), asc(s.productUnits.name)),
          tx.selectDistinctOn([s.dailyPrices.productId], {
            productId: s.dailyPrices.productId, price: s.dailyPrices.price, date: s.dailyPrices.date,
          }).from(s.dailyPrices).where(and(inArray(s.dailyPrices.productId, ids), lte(s.dailyPrices.date, today)))
            .orderBy(s.dailyPrices.productId, desc(s.dailyPrices.date)),
          tx.execute<{ produk_satuan_id: string; tersedia: boolean }>(
            sql`select produk_satuan_id, tersedia from ketersediaan_produk(${store.id})`),
          tx.select({ productId: s.productPhotos.productId, id: s.productPhotos.id }).from(s.productPhotos).where(inArray(s.productPhotos.productId, ids)),
        ]);
        const available = new Set(availability.rows.filter((r) => r.tersedia).map((r) => r.produk_satuan_id));

        const items = products.map((p) => {
          const daily = prices.find((d) => d.productId === p.id);
          const usesDaily = p.kind === 'timbang' || p.kind === 'satuan';
          const priced = units.filter((u) => u.productId === p.id).flatMap((u) => {
            const price = u.isBase && usesDaily ? daily?.price ?? null : u.price;
            if (price === null) return [];
            return [{
              id: u.id, name: u.name, content: trimDecimal(u.content), isBase: u.isBase, price,
              available: available.has(u.id),
              wholesale: u.wholesalePrice !== null && u.wholesaleMinQuantity !== null
                ? { price: u.wholesalePrice, minQuantity: trimDecimal(u.wholesaleMinQuantity) } : null,
            }];
          });
          return {
            id: p.id, name: p.name, categoryId: p.categoryId, kind: p.kind, photoId: photos.find((f) => f.productId === p.id)?.id ?? null,
            serviceDurationHours: p.serviceDurationHours ?? null,
            priceDate: usesDaily && daily ? daily.date : null, units: priced,
          };
        });
        return { categories, items, nextCursor: products.length === query.limit ? String(offset + query.limit) : null };
      });
      if (!result) return fail(reply, 404, 'toko_tidak_ditemukan', notFound);
      return result;
    },
  };
}

import { schema as s } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { requireFeature } from '../guard';
import type { Handler } from './auth';
import { context, inStore, M, Refused } from './store-scope';
import { type ProductBody, type ProductPatch, type CatalogDeps, wholesaleColumns, assertRoomForProduct, assertCategory, assertCanBeIngredient, recipeCountOf, setDailyPrice } from './catalog-support';
import { loadProducts } from './catalog-query';

/** Listing, creating and changing products. */
export function productHandlers(deps: CatalogDeps): Record<string, Handler> {
  return {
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
  };
}

import { schema as s } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused } from './store-scope';
import { type CatalogDeps, recipeOf } from './catalog-support';

/** The recipe of a menu item. */
export function recipeHandlers(deps: CatalogDeps): Record<string, Handler> {
  return {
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
  };
}

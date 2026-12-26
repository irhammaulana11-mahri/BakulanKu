import { schema as s } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused } from './store-scope';
import { type CatalogDeps, DAILY_PRICED, setDailyPrice, dailyPrices } from './catalog-support';

/** The daily price list. */
export function dailyPriceHandlers(deps: CatalogDeps): Record<string, Handler> {
  return {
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

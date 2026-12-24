/**
 * Goods running out. Reads the same rule as the product list: a tracked, active product is `habis` at zero or below, and `menipis`
 * when its own minimum is set and the stock is at or under it. The counts cover every such product; the list only the first few.
 */
import { schema as s } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { inStore, M, type StoreDeps } from './store-scope';

export function lowStockHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/stock/low`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { limit } = request.query as z.infer<typeof apiSchema.lowStockQuery>;
      const isEmpty = sql`${s.productStock.onHand} <= 0`;
      const isLow = sql`${s.productStock.minimum} > 0 AND ${s.productStock.onHand} <= ${s.productStock.minimum}`;
      const tracked = and(eq(s.products.tracksStock, true), eq(s.products.isActive, true), sql`(${isEmpty} OR ${isLow})`);

      const [counts] = await tx.select({
        empty: sql<number>`count(*) filter (where ${isEmpty})::int`,
        low: sql<number>`count(*) filter (where not (${isEmpty}))::int`,
      }).from(s.products)
        .innerJoin(s.productStock, and(eq(s.productStock.productId, s.products.id), eq(s.productStock.storeId, s.products.storeId)))
        .where(tracked);

      const rows = await tx.select({
        productId: s.products.id, name: s.products.name, unit: s.products.unit,
        onHand: sql<string>`trim_scale(${s.productStock.onHand})::text`,
        minimum: sql<string | null>`trim_scale(${s.productStock.minimum})::text`,
        empty: sql<boolean>`(${isEmpty})`,
      }).from(s.products)
        .innerJoin(s.productStock, and(eq(s.productStock.productId, s.products.id), eq(s.productStock.storeId, s.products.storeId)))
        .where(tracked)
        .orderBy(sql`(${isEmpty}) desc`, asc(s.products.name), asc(s.products.id))
        .limit(limit);

      return {
        emptyCount: counts?.empty ?? 0,
        lowCount: counts?.low ?? 0,
        items: rows.map(({ empty, ...row }) => ({ ...row, level: empty ? 'habis' as const : 'menipis' as const })),
      };
    }),
  };
}

/**
 * Best sellers of a period. Reads the same finished, available lines as the profit report, so a cancelled order and a line nobody got
 * are never counted; a line without a known cost makes the cost of its product unknown instead of being guessed.
 */
import { schema as s } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

const dayNumber = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000;
const money = (value: ReturnType<typeof sql>) => sql<number>`coalesce(sum(${value}), 0)`.mapWith(Number);

export function bestSellerHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/reports/best-sellers`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const query = request.query as z.infer<typeof apiSchema.bestSellersQuery>;
      const { store } = context(request);
      const [row] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, store.storeId));
      const to = query.to ?? today;
      const from = query.from ?? `${to.slice(0, 8)}01`;
      if (from > to) throw new Refused(400, 'rentang_tanggal', 'Tanggal awal tidak boleh sesudah tanggal akhir.');
      if (dayNumber(to) - dayNumber(from) + 1 > apiSchema.CASH_REPORT_MAX_DAYS) {
        throw new Refused(400, 'rentang_terlalu_panjang', `Laporan paling lama ${apiSchema.CASH_REPORT_MAX_DAYS} hari. Pilih periode yang lebih pendek.`);
      }
      const finishedDay = sql`(${s.orders.completedAt} at time zone ${row!.timezone})::date`;
      const sourceFilter = query.source === 'kasir' ? sql`${s.orders.source} = 'kasir'`
        : query.source === 'online' ? sql`${s.orders.source} <> 'kasir'` : sql`true`;
      const lines = tx.select({
        // A line whose product is gone is grouped by its own name and unit.
        key: sql<string>`coalesce(${s.orderItems.productId}::text, 'n:' || ${s.orderItems.productName} || ':' || ${s.orderItems.unit})`.as('key'),
        productId: s.orderItems.productId,
        name: s.orderItems.productName,
        unit: sql<string>`coalesce(${s.products.unit}, ${s.orderItems.unit})`.as('unit'),
        base: sql<string>`${s.orderItems.finalQuantity} * ${s.orderItems.unitContent}`.as('base'),
        subtotal: s.orderItems.finalSubtotal,
        cost: s.orderItemCosts.cost,
      }).from(s.orderItems)
        .innerJoin(s.orders, and(eq(s.orders.id, s.orderItems.orderId), eq(s.orders.storeId, s.orderItems.storeId)))
        .leftJoin(s.products, and(eq(s.products.id, s.orderItems.productId), eq(s.products.storeId, s.orderItems.storeId)))
        .leftJoin(s.orderItemCosts, and(eq(s.orderItemCosts.orderItemId, s.orderItems.id), eq(s.orderItemCosts.storeId, s.orderItems.storeId)))
        .where(and(
          eq(s.orderItems.storeId, store.storeId), eq(s.orders.status, 'selesai'), eq(s.orderItems.status, 'tersedia'),
          sql`${s.orderItems.finalSubtotal} > 0`, sql`${finishedDay} between ${from}::date and ${to}::date`, sourceFilter,
        )).as('lines');

      const [total] = await tx.select({ sales: money(sql`${lines.subtotal}`) }).from(lines);
      const sales = sql`sum(${lines.subtotal})`;
      // Cost is known only when every line has one; then profit is sales minus cost.
      const unknown = sql`count(*) filter (where ${lines.cost} is null) > 0`;
      const cost = sql`case when ${unknown} then null else sum(${lines.cost}) end`;
      const order = query.sort === 'sales' ? sql`${sales} desc`
        : query.sort === 'profit' ? sql`(case when ${unknown} then null else ${sales} - sum(${lines.cost}) end) desc nulls last`
          : sql`sum(${lines.base}) desc`;
      const rows = await tx.select({
        productId: sql<string | null>`(array_agg(${lines.productId}))[1]`,
        name: sql<string>`max(${lines.name})`,
        unit: sql<string>`max(${lines.unit})`,
        quantity: sql<string>`trim_scale(round(sum(${lines.base}), 3))::text`,
        sales: money(sql`${lines.subtotal}`),
        cost: sql<number | null>`${cost}`.mapWith((value) => (value === null ? null : Number(value))),
      }).from(lines).groupBy(lines.key).orderBy(order, sql`max(${lines.name})`).limit(query.limit);

      return {
        from, to, source: query.source, sort: query.sort, totalSales: total!.sales,
        items: rows.map((item) => ({ ...item, profit: item.cost === null ? null : item.sales - item.cost })),
      };
    }),
  };
}

/**
 * Feature 4: profit report. Sales of orders finished in the period, minus the cost of those goods taken at the moment they were handed
 * over (`item_pesanan_modal`), minus running costs. Purchases are stock, not a running cost. A line whose cost is not known is counted
 * apart, never guessed.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, eq, gte, isNull, lte, ne, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

const PRODUCT_LIMIT = 20;
const dayNumber = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000;
const sum = (value: ReturnType<typeof sql>) => sql<number>`coalesce(sum(${value}), 0)`.mapWith(Number);

export async function profitReport(tx: Transaction, storeId: string, timezone: string, from: string, to: string) {
  if (from > to) throw new Refused(400, 'rentang_tanggal', 'Tanggal awal tidak boleh sesudah tanggal akhir.');
  if (dayNumber(to) - dayNumber(from) + 1 > apiSchema.CASH_REPORT_MAX_DAYS) {
    throw new Refused(400, 'rentang_terlalu_panjang', `Laporan paling lama ${apiSchema.CASH_REPORT_MAX_DAYS} hari. Pilih periode yang lebih pendek.`);
  }
  // A sale counts on the store's own day it was handed over.
  const finishedDay = sql`(${s.orders.completedAt} at time zone ${timezone})::date`;
  const lines = tx.select({
    name: s.orderItems.productName,
    subtotal: s.orderItems.finalSubtotal,
    cost: s.orderItemCosts.cost,
  }).from(s.orderItems)
    .innerJoin(s.orders, and(eq(s.orders.id, s.orderItems.orderId), eq(s.orders.storeId, s.orderItems.storeId)))
    .leftJoin(s.orderItemCosts, and(eq(s.orderItemCosts.orderItemId, s.orderItems.id), eq(s.orderItemCosts.storeId, s.orderItems.storeId)))
    .where(and(
      eq(s.orderItems.storeId, storeId), eq(s.orders.status, 'selesai'), eq(s.orderItems.status, 'tersedia'),
      sql`${s.orderItems.finalSubtotal} is not null`, sql`${finishedDay} between ${from}::date and ${to}::date`,
    )).as('lines');

  const [totals] = await tx.select({
    salesWithCost: sum(sql`case when ${lines.cost} is not null then ${lines.subtotal} else 0 end`),
    salesWithoutCost: sum(sql`case when ${lines.cost} is null then ${lines.subtotal} else 0 end`),
    linesWithoutCost: sql<number>`count(*) filter (where ${lines.cost} is null)::int`,
    costOfGoods: sum(sql`${lines.cost}`),
  }).from(lines);
  const products = await tx.select({
    productName: lines.name, sales: sum(sql`${lines.subtotal}`), costOfGoods: sum(sql`${lines.cost}`),
  }).from(lines).where(sql`${lines.cost} is not null`).groupBy(lines.name)
    .orderBy(sql`sum(${lines.subtotal}) - sum(${lines.cost}) desc`, lines.name).limit(PRODUCT_LIMIT);

  // Purchases are stock; a cancelled expense is no cost.
  const byCategory = await tx.select({ category: s.expenses.category, amount: sum(sql`${s.expenses.amount}`) }).from(s.expenses)
    .where(and(eq(s.expenses.storeId, storeId), gte(s.expenses.date, from), lte(s.expenses.date, to), isNull(s.expenses.voidedAt), ne(s.expenses.category, 'kulakan')))
    .groupBy(s.expenses.category);

  const operatingExpenses = byCategory.reduce((total, row) => total + row.amount, 0);
  const grossProfit = totals!.salesWithCost - totals!.costOfGoods;
  return {
    from, to,
    sales: totals!.salesWithCost + totals!.salesWithoutCost, salesWithCost: totals!.salesWithCost, salesWithoutCost: totals!.salesWithoutCost,
    linesWithoutCost: totals!.linesWithoutCost, costOfGoods: totals!.costOfGoods, grossProfit, operatingExpenses,
    profit: grossProfit - operatingExpenses, complete: totals!.linesWithoutCost === 0,
    expensesByCategory: byCategory.filter((row) => row.amount !== 0),
    products: products.map((row) => ({ ...row, profit: row.sales - row.costOfGoods })),
  };
}

export function profitHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/profit/report`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const query = request.query as z.infer<typeof apiSchema.cashReportQuery>;
      const { store } = context(request);
      const [row] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, store.storeId));
      const to = query.to ?? today;
      return profitReport(tx, store.storeId, row!.timezone, query.from ?? `${to.slice(0, 8)}01`, to);
    }),
  };
}

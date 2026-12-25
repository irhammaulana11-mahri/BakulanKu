/**
 * Best sellers of a period. Reads the same finished, available lines as the profit report, so a cancelled order and a line nobody got
 * are never counted; a line without a known cost makes the cost of its product unknown instead of being guessed.
 */
import { schema as s, withContext, type Transaction } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { Handler } from './auth';
import { buildWorkbook } from '../xlsx';
import { XLSX_TYPE } from './contract';
import { fail } from './errors';
import { stallsOf } from './stalls';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

const dayNumber = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000;
const money = (value: ReturnType<typeof sql>) => sql<number>`coalesce(sum(${value}), 0)`.mapWith(Number);

const SORT_NAME = { quantity: 'Paling banyak terjual', sales: 'Penjualan terbesar', profit: 'Untung terbesar' } as const;
const SOURCE_NAME = { all: 'Semua penjualan', kasir: 'Kasir saja', online: 'Pesanan online saja' } as const;

/** Per stall and product, how many a stall keeps in its own list before the merge. */
const PER_STALL = 500;
interface MergedItem {
  name: string; unit: string; thousandths: number; sales: number; cost: number | null;
  byStall: { storeId: string; name: string; quantity: string }[];
}

type Ranking = Pick<z.infer<typeof apiSchema.bestSellersQuery>, 'sort' | 'source'>;

/** The ranked products of one store for a period already checked; the caller is in that store's context. */
export async function rankProducts(tx: Transaction, storeId: string, opts: Ranking & { limit: number }, from: string, to: string) {
  const [zone] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, storeId));
  const timezone = zone!.timezone;
  const finishedDay = sql`(${s.orders.completedAt} at time zone ${timezone})::date`;
  const sourceFilter = opts.source === 'kasir' ? sql`${s.orders.source} = 'kasir'`
    : opts.source === 'online' ? sql`${s.orders.source} <> 'kasir'` : sql`true`;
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
      eq(s.orderItems.storeId, storeId), eq(s.orders.status, 'selesai'), eq(s.orderItems.status, 'tersedia'),
      sql`${s.orderItems.finalSubtotal} > 0`, sql`${finishedDay} between ${from}::date and ${to}::date`, sourceFilter,
    )).as('lines');

  const [total] = await tx.select({ sales: money(sql`${lines.subtotal}`) }).from(lines);
  const sales = sql`sum(${lines.subtotal})`;
  // Cost is known only when every line has one; then profit is sales minus cost.
  const unknown = sql`count(*) filter (where ${lines.cost} is null) > 0`;
  const cost = sql`case when ${unknown} then null else sum(${lines.cost}) end`;
  const order = opts.sort === 'sales' ? sql`${sales} desc`
    : opts.sort === 'profit' ? sql`(case when ${unknown} then null else ${sales} - sum(${lines.cost}) end) desc nulls last`
      : sql`sum(${lines.base}) desc`;
  const rows = await tx.select({
    productId: sql<string | null>`(array_agg(${lines.productId}))[1]`,
    name: sql<string>`max(${lines.name})`,
    unit: sql<string>`max(${lines.unit})`,
    quantity: sql<string>`trim_scale(round(sum(${lines.base}), 3))::text`,
    sales: money(sql`${lines.subtotal}`),
    cost: sql<number | null>`${cost}`.mapWith((value) => (value === null ? null : Number(value))),
  }).from(lines).groupBy(lines.key).orderBy(order, sql`max(${lines.name})`).limit(opts.limit);

  return { totalSales: total!.sales, rows };
}

/** Rejects a period that is backwards or longer than a report may be. */
function checkPeriod(from: string, to: string) {
  if (from > to) throw new Refused(400, 'rentang_tanggal', 'Tanggal awal tidak boleh sesudah tanggal akhir.');
  if (dayNumber(to) - dayNumber(from) + 1 > apiSchema.CASH_REPORT_MAX_DAYS) {
    throw new Refused(400, 'rentang_terlalu_panjang', `Laporan paling lama ${apiSchema.CASH_REPORT_MAX_DAYS} hari. Pilih periode yang lebih pendek.`);
  }
}

export function bestSellerHandlers(deps: StoreDeps): Record<string, Handler> {
  /** The ranking over every awake stall of the owner, merged by name and base unit. Returns null once an answer (a refusal) has been sent. */
  async function combined(request: FastifyRequest, reply: FastifyReply, query: Pick<z.infer<typeof apiSchema.bestSellersQuery>, 'from' | 'to' | 'source' | 'sort'>, limit: number) {
      const { store, userId } = context(request);
      const listed = await inStore(deps, request, reply, async (tx, today) => ({
        today, stalls: (await stallsOf(tx, store.parentStoreId ?? store.storeId, store, deps.now())).filter((stall) => !stall.asleep),
      }));
      if (reply.sent) return null;
      const { today, stalls } = listed as { today: string; stalls: { storeId: string; name: string }[] };
      const to = query.to ?? today;
      const from = query.from ?? `${to.slice(0, 8)}01`;
      try {
        checkPeriod(from, to);
        let totalSales = 0;
        const merged = new Map<string, MergedItem>();
        for (const stall of stalls) {
          const ranked = await withContext(deps.db, { userId, storeId: stall.storeId }, (tx) => rankProducts(tx, stall.storeId, { ...query, limit: PER_STALL }, from, to));
          totalSales += ranked.totalSales;
          for (const row of ranked.rows) {
            const key = `${row.name.trim().toLowerCase()}|${row.unit.trim().toLowerCase()}`;
            const thousandths = Math.round(Number(row.quantity) * 1000);
            const known = merged.get(key);
            if (known) {
              known.thousandths += thousandths;
              known.sales += row.sales;
              known.cost = known.cost === null || row.cost === null ? null : known.cost + row.cost;
              known.byStall.push({ storeId: stall.storeId, name: stall.name, quantity: row.quantity });
            } else {
              merged.set(key, { name: row.name, unit: row.unit, thousandths, sales: row.sales, cost: row.cost, byStall: [{ storeId: stall.storeId, name: stall.name, quantity: row.quantity }] });
            }
          }
        }
        const profitOf = (item: MergedItem) => (item.cost === null ? null : item.sales - item.cost);
        const ranked = [...merged.values()].sort((a, b) => {
          const by = query.sort === 'sales' ? b.sales - a.sales
            : query.sort === 'profit' ? (profitOf(b) ?? Number.NEGATIVE_INFINITY) - (profitOf(a) ?? Number.NEGATIVE_INFINITY)
              : b.thousandths - a.thousandths;
          return by || a.name.localeCompare(b.name, 'id');
        }).slice(0, limit);
        return {
          from, to, source: query.source, sort: query.sort, totalSales, stallCount: stalls.length,
          items: ranked.map((item) => ({
            name: item.name, unit: item.unit, quantity: (item.thousandths / 1000).toString(), sales: item.sales, cost: item.cost, profit: profitOf(item), byStall: item.byStall,
          })),
        };
      } catch (error) {
        // Only a refusal is answered here; anything else goes to the error handler, so it becomes a 5xx instead of a request left waiting.
        if (!(error instanceof Refused)) throw error;
        fail(reply, error.status, error.code, error.answer);
        return null;
      }
    
  }

  return {
    [`GET ${M}/reports/best-sellers`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const query = request.query as z.infer<typeof apiSchema.bestSellersQuery>;
      const { store } = context(request);
      const to = query.to ?? today;
      const from = query.from ?? `${to.slice(0, 8)}01`;
      checkPeriod(from, to);
      const { totalSales, rows } = await rankProducts(tx, store.storeId, query, from, to);
      return {
        from, to, source: query.source, sort: query.sort, totalSales,
        items: rows.map((item) => ({ ...item, profit: item.cost === null ? null : item.sales - item.cost })),
      };
    }),

    [`GET ${M}/reports/best-sellers/export`]: async (request, reply) => {
      const query = request.query as z.infer<typeof apiSchema.bestSellersExportQuery>;
      const { store } = context(request);
      const built = await inStore(deps, request, reply, async (tx, today) => {
        const to = query.to ?? today;
        const from = query.from ?? `${to.slice(0, 8)}01`;
        checkPeriod(from, to);
        const { totalSales, rows } = await rankProducts(tx, store.storeId, { ...query, limit: apiSchema.BEST_SELLER_EXPORT_MAX }, from, to);
        return { from, to, totalSales, rows };
      });
      if (reply.sent) return reply;
      const { from, to, totalSales, rows } = built as { from: string; to: string; totalSales: number; rows: Awaited<ReturnType<typeof rankProducts>>['rows'] };
            const sheets = [
        { name: 'Ringkasan', widths: [30, 22], rows: [
          ['Barang terlaris', ''], ['Dari tanggal', from], ['Sampai tanggal', to], ['Asal penjualan', SOURCE_NAME[query.source]], ['Diurutkan menurut', SORT_NAME[query.sort]],
          ['Total penjualan periode (rupiah)', totalSales], ['Jumlah barang di daftar', rows.length],
        ] },
        { name: 'Barang terlaris', widths: [6, 36, 10, 16, 18, 12, 18, 18], rows: [
          ['No', 'Barang', 'Satuan', 'Jumlah terjual', 'Penjualan (rupiah)', 'Bagian (%)', 'Modal (rupiah)', 'Untung (rupiah)'],
          ...rows.map((item, index) => [
            index + 1, item.name, item.unit, { quantity: item.quantity }, item.sales,
            totalSales > 0 ? Math.round((item.sales / totalSales) * 100) : 0,
            item.cost, item.cost === null ? null : item.sales - item.cost,
          ]),
        ] },
      ];
      return reply
        .header('content-type', XLSX_TYPE)
        .header('content-disposition', `attachment; filename="terlaris-${from}-${to}.xlsx"`)
        .header('cache-control', 'no-store')
        .send(buildWorkbook(sheets));
    },

    /**
     * The same ranking over every awake stall of the owner (Juragan, owner only). Each stall is ranked in its own database context and
     * the lists are merged here by name and base unit, so nothing is joined across stores. A cost is known only when every stall knows it.
     */
    [`GET ${M}/stalls/best-sellers`]: async (request, reply) => {
      const query = request.query as z.infer<typeof apiSchema.bestSellersQuery>;
      return (await combined(request, reply, query, query.limit)) ?? reply;
    },

    [`GET ${M}/stalls/best-sellers/export`]: async (request, reply) => {
      const query = request.query as z.infer<typeof apiSchema.bestSellersExportQuery>;
      const report = await combined(request, reply, query, apiSchema.BEST_SELLER_EXPORT_MAX);
      if (!report) return reply;
      const sheets = [
        { name: 'Ringkasan', widths: [30, 22], rows: [
          ['Barang terlaris semua lapak', ''], ['Dari tanggal', report.from], ['Sampai tanggal', report.to], ['Jumlah lapak', report.stallCount],
          ['Asal penjualan', SOURCE_NAME[query.source]], ['Diurutkan menurut', SORT_NAME[query.sort]],
          ['Total penjualan periode (rupiah)', report.totalSales], ['Jumlah barang di daftar', report.items.length],
        ] },
        { name: 'Barang terlaris', widths: [6, 36, 10, 16, 18, 12, 18, 18, 48], rows: [
          ['No', 'Barang', 'Satuan', 'Jumlah terjual', 'Penjualan (rupiah)', 'Bagian (%)', 'Modal (rupiah)', 'Untung (rupiah)', 'Per lapak'],
          ...report.items.map((item, index) => [
            index + 1, item.name, item.unit, { quantity: item.quantity }, item.sales,
            report.totalSales > 0 ? Math.round((item.sales / report.totalSales) * 100) : 0,
            item.cost, item.profit, item.byStall.map((stall) => `${stall.name}: ${stall.quantity}`).join(' · '),
          ]),
        ] },
      ];
      return reply
        .header('content-type', XLSX_TYPE)
        .header('content-disposition', `attachment; filename="terlaris-semua-lapak-${report.from}-${report.to}.xlsx"`)
        .header('cache-control', 'no-store')
        .send(buildWorkbook(sheets));
    },
  };
}

/** C10: stock history and single-product corrections. Every correction is a new movement plus an audit row. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, canUse, costOfStock, formatStock, parseStock } from '@bakulanku/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { trimDecimal } from '../store-time';
import { buildWorkbook } from '../xlsx';
import type { Handler } from './auth';
import { XLSX_TYPE } from './contract';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type Adjustment = z.infer<typeof apiSchema.stockAdjustmentBody>;

const notFound = () => new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');

async function findProduct(tx: Transaction, storeId: string, productId: string) {
  const [product] = await tx.select().from(s.products)
    .where(and(eq(s.products.id, productId), eq(s.products.storeId, storeId)));
  if (!product) throw notFound();
  return product;
}

/** Movements as the API shows them: no cost value, the recorder's name and the order number if any. */
function movements(tx: Transaction) {
  return tx.select({
    id: s.stockMovements.id, kind: s.stockMovements.kind, quantity: s.stockMovements.quantity,
    reason: s.stockMovements.reason, orderNumber: s.orders.number, recordedByName: s.users.name,
    createdAt: s.stockMovements.createdAt,
  }).from(s.stockMovements)
    .leftJoin(s.users, eq(s.users.id, s.stockMovements.recordedBy))
    .leftJoin(s.orderItems, eq(s.orderItems.id, s.stockMovements.orderItemId))
    .leftJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
    .$dynamic();
}

type MovementRow = Awaited<ReturnType<ReturnType<typeof movements>['execute']>>[number];
const view = (m: MovementRow) => ({
  id: m.id, kind: m.kind, quantity: trimDecimal(m.quantity), reason: m.reason,
  orderNumber: m.orderNumber === null ? null : String(m.orderNumber), recordedByName: m.recordedByName,
  createdAt: m.createdAt.toISOString(),
});

async function movementById(tx: Transaction, id: string) {
  const [row] = await movements(tx).where(eq(s.stockMovements.id, id));
  return view(row!);
}

async function onHand(tx: Transaction, productId: string) {
  const [row] = await tx.select({ onHand: s.productStock.onHand }).from(s.productStock)
    .where(eq(s.productStock.productId, productId));
  return trimDecimal(row!.onHand);
}

/** The signed change a request asks for, in thousandths of the base unit. */
function changeFor(body: Adjustment, current: bigint): bigint {
  if (body.kind === 'masuk') return parseStock(body.quantity);
  if (body.kind === 'rusak') return -parseStock(body.quantity);
  return parseStock(body.countedQuantity) - current;
}

const requested = (body: Adjustment) => (body.kind === 'penyesuaian' ? body.countedQuantity : body.quantity);

/** A retry with the same key must be the same request; masuk/rusak can be compared exactly. */
function sameRequest(existing: typeof s.stockMovements.$inferSelect, body: Adjustment) {
  if (existing.productId !== body.productId || existing.kind !== body.kind || existing.reason !== body.reason) return false;
  return body.kind === 'penyesuaian' || parseStock(existing.quantity) === changeFor(body, 0n);
}

const dayNumber = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000;

/** Per product, what the shelf held at the start of the period, what moved in it, and what it held at the end. */
export async function stockReport(tx: Transaction, storeId: string, timezone: string, from: string, to: string) {
  if (from > to) throw new Refused(400, 'rentang_tanggal', 'Tanggal awal tidak boleh sesudah tanggal akhir.');
  if (dayNumber(to) - dayNumber(from) + 1 > apiSchema.CASH_REPORT_MAX_DAYS) {
    throw new Refused(400, 'rentang_terlalu_panjang', `Laporan paling lama ${apiSchema.CASH_REPORT_MAX_DAYS} hari. Pilih periode yang lebih pendek.`);
  }
  const day = sql`(${s.stockMovements.createdAt} at time zone ${timezone})::date`;
  const inPeriod = sql`${day} between ${from}::date and ${to}::date`;
  const total = (condition: ReturnType<typeof sql>) => sql<string>`coalesce(sum(${s.stockMovements.quantity}) filter (where ${condition}), 0)::text`;
  const rows = await tx.select({
    productId: s.products.id, name: s.products.name, unit: s.productUnits.name,
    opening: total(sql`${day} < ${from}::date`),
    received: total(sql`${inPeriod} and ${s.stockMovements.kind} = 'masuk'`),
    out: total(sql`${inPeriod} and ${s.stockMovements.kind} = 'keluar'`),
    damaged: total(sql`${inPeriod} and ${s.stockMovements.kind} = 'rusak'`),
    adjustment: total(sql`${inPeriod} and ${s.stockMovements.kind} = 'penyesuaian'`),
  }).from(s.stockMovements)
    .innerJoin(s.products, and(eq(s.products.id, s.stockMovements.productId), eq(s.products.storeId, s.stockMovements.storeId)))
    .innerJoin(s.productUnits, and(eq(s.productUnits.productId, s.products.id), eq(s.productUnits.isBase, true)))
    .where(and(eq(s.stockMovements.storeId, storeId), sql`${day} <= ${to}::date`))
    .groupBy(s.products.id, s.products.name, s.productUnits.name)
    .orderBy(s.products.name, s.products.id);
  const thousandths = (value: string) => parseStock(value);
  return {
    from, to,
    items: rows.flatMap((row) => {
      const [opening, received, out, damaged, adjustment] = [row.opening, row.received, row.out, row.damaged, row.adjustment].map(thousandths) as [bigint, bigint, bigint, bigint, bigint];
      // A product that did not move and held nothing is not in the report.
      if (opening === 0n && received === 0n && out === 0n && damaged === 0n && adjustment === 0n) return [];
      const show = (n: bigint) => formatStock(n);
      return [{
        productId: row.productId, name: row.name, unit: row.unit, opening: show(opening), received: show(received),
        // Out and damaged are stored as negative quantities; the report shows how much left.
        sold: show(-out), damaged: show(-damaged), adjustment: show(adjustment), closing: show(opening + received + out + damaged + adjustment),
      }];
    }),
  };
}

export function stockHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    // The same report as a workbook (Juragan: `excel_export`). Quantities only, like the report; the store's name is the only name in it.
    [`GET ${M}/stock/export`]: async (request, reply) => {
      const query = request.query as z.infer<typeof apiSchema.cashReportQuery>;
      const { store } = context(request);
      const built = await inStore(deps, request, reply, async (tx, today) => {
        const [row] = await tx.select({ timezone: s.stores.timezone, name: s.stores.name }).from(s.stores).where(eq(s.stores.id, store.storeId));
        const to = query.to ?? today;
        return { storeName: row!.name, report: await stockReport(tx, store.storeId, row!.timezone, query.from ?? `${to.slice(0, 8)}01`, to) };
      });
      if (reply.sent) return reply;
      const { storeName, report } = built as { storeName: string; report: Awaited<ReturnType<typeof stockReport>> };
      const q = (quantity: string) => ({ quantity });
      return reply
        .header('content-type', XLSX_TYPE)
        .header('content-disposition', `attachment; filename="stok-${report.from}-${report.to}.xlsx"`)
        .header('cache-control', 'no-store')
        .send(buildWorkbook([
          { name: 'Ringkasan', widths: [34, 30], rows: [
            ['Laporan keluar masuk barang', storeName], ['Dari tanggal', report.from], ['Sampai tanggal', report.to], ['Jumlah barang yang bergerak', report.items.length],
          ] },
          { name: 'Stok per barang', widths: [34, 10, 12, 12, 12, 12, 14, 12], rows: [
            ['Barang', 'Satuan', 'Stok awal', 'Masuk', 'Keluar', 'Rusak', 'Penyesuaian', 'Stok akhir'],
            ...report.items.map((i) => [i.name, i.unit, q(i.opening), q(i.received), q(i.sold), q(i.damaged), q(i.adjustment), q(i.closing)]),
          ] },
        ]));
    },

    [`GET ${M}/stock/report`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const query = request.query as z.infer<typeof apiSchema.cashReportQuery>;
      const { store } = context(request);
      const [row] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, store.storeId));
      const to = query.to ?? today;
      return stockReport(tx, store.storeId, row!.timezone, query.from ?? `${to.slice(0, 8)}01`, to);
    }),

    [`GET ${M}/products/:productId/stock-movements`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { productId } = request.params as { productId: string };
      const query = request.query as z.infer<typeof apiSchema.stockMovementQuery>;
      await findProduct(tx, context(request).store.storeId, productId);
      const offset = Math.max(0, Number(query.cursor ?? 0) || 0);
      const rows = await movements(tx).where(eq(s.stockMovements.productId, productId))
        .orderBy(desc(s.stockMovements.createdAt), desc(s.stockMovements.id)).limit(query.limit).offset(offset);
      return { items: rows.map(view), nextCursor: rows.length === query.limit ? String(offset + query.limit) : null };
    }),

    [`POST ${M}/stock-adjustments`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const body = request.body as Adjustment;
      const key = request.headers['idempotency-key'] as string;
      const { store, userId } = context(request);

      // Same key at the same moment: the second waits, then finds the first one's movement.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`stok:${store.storeId}:${key}`}, 0))`);
      const [earlier] = await tx.select().from(s.stockMovements)
        .where(and(eq(s.stockMovements.storeId, store.storeId), eq(s.stockMovements.idempotencyKey, key)));
      if (earlier) {
        if (!sameRequest(earlier, body)) {
          throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk perubahan stok lain. Muat ulang lalu coba lagi.');
        }
        reply.status(201);
        return { stock: await onHand(tx, earlier.productId), movement: await movementById(tx, earlier.id) };
      }

      // Where purchasing exists, goods come in through a purchase: a stock-in without a price would leave the cost of goods unknown.
      if (body.kind === 'masuk' && canUse('purchasing', store, deps.now())) {
        throw new Refused(400, 'pakai_kulakan', 'Barang masuk dicatat lewat Kulakan, supaya modalnya ikut terhitung.');
      }
      const product = await findProduct(tx, store.storeId, body.productId);
      if (!product.tracksStock) {
        throw new Refused(400, 'stok_tidak_dicatat', `Stok ${product.name} tidak dicatat. Nyalakan pencatatan stok dulu di pengaturan barang.`);
      }
      if (product.kind !== 'timbang' && parseStock(requested(body)) % 1000n !== 0n) {
        throw new Refused(400, 'jumlah_pecahan', `${product.name} dihitung per ${product.unit}, jadi jumlahnya harus bulat.`);
      }

      // Lock the balance so a sale or another recount cannot slip in between reading and writing.
      const [balance] = await tx.select().from(s.productStock)
        .where(eq(s.productStock.productId, product.id)).for('update');
      const before = parseStock(balance!.onHand);
      const change = changeFor(body, before);
      reply.status(201);
      if (change === 0n) return { stock: formatStock(before), movement: null };

      const quantity = formatStock(change);
      const value = change < 0n ? -costOfStock(balance!.value, balance!.onHand, formatStock(-change)) : 0;
      const [movement] = await tx.insert(s.stockMovements).values({
        storeId: store.storeId, productId: product.id, kind: body.kind, quantity, value,
        reason: body.reason, recordedBy: userId, idempotencyKey: key,
      }).returning({ id: s.stockMovements.id });
      const after = formatStock(before + change);
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: 'stok.koreksi', category: 'keuangan', storeId: store.storeId,
        objectType: 'produk', objectId: product.id, reason: body.reason,
        detail: { kind: body.kind, quantity, before: formatStock(before), after },
      });
      return { stock: after, movement: await movementById(tx, movement!.id) };
    }, {
      action: 'stok.koreksi', category: 'keuangan', objectType: 'produk',
      objectId: (request.body as Adjustment).productId, reason: (request.body as Adjustment).reason,
    }),
  };
}

/**
 * Kasir open bills: a tab kept for a buyer who is still shopping. Goods leave stock the moment they are put on the bill, at the price
 * of that moment; nothing is paid or booked in the cash book until the bill is paid.
 */
import { schema as s, storeCanTakeOrder, type Transaction } from '@bakulanku/db';
import { estimateReadyAt, MAX_OPEN_BILLS, nextReadyAt, parseQuantity, sumRupiah, type apiSchema } from '@bakulanku/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { hashSessionToken } from '../session';
import { trimDecimal } from '../store-time';
import type { Handler } from './auth';
import { fail } from './errors';
import { view, views } from './merchant-orders';
import { takeFromStock } from './pickups';
import { assertMayUseBon, checkShelf, priceLines, recordSalePayment } from './pos-sales';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

const BILL_CANCEL_ACTION = 'kasir.bill_dibatalkan';

type OpenBody = z.infer<typeof apiSchema.posBillOpenBody>;
type ItemsBody = z.infer<typeof apiSchema.posBillItemsBody>;
type ReasonBody = z.infer<typeof apiSchema.reasonBody>;
type PayBody = z.infer<typeof apiSchema.posBillPayBody>;

/** Locks a bill of this store that is still open, so two requests on the same bill take turns. */
export async function lockBill(tx: Transaction, storeId: string, orderId: string) {
  const [order] = await tx.select().from(s.orders)
    .where(and(eq(s.orders.id, orderId), eq(s.orders.storeId, storeId), eq(s.orders.source, 'kasir'))).for('update');
  if (!order) {
    throw new Refused(404, 'bill_tidak_ada', 'Bill tidak ditemukan.');
  }
  if (order.status !== 'bill_terbuka') throw new Refused(409, 'bill_sudah_ditutup', 'Bill ini sudah dibayar atau dibatalkan.');
  return order;
}

/**
 * The bill's total is what is still on it: the lines that stand, at the prices frozen on them. Only the final total moves: the app role
 * may not update `total_perkiraan` (no column grant), so the estimate stays at the first batch until a migration grants it.
 */
export async function recomputeBillTotal(tx: Transaction, orderId: string) {
  const rows = await tx.select({ subtotal: s.orderItems.finalSubtotal, hours: s.products.serviceDurationHours }).from(s.orderItems)
    .leftJoin(s.products, and(eq(s.products.id, s.orderItems.productId), eq(s.products.storeId, s.orderItems.storeId)))
    .where(and(eq(s.orderItems.orderId, orderId), eq(s.orderItems.status, 'tersedia')));
  const total = sumRupiah(rows.map((r) => r.subtotal ?? 0));
  const [order] = await tx.select({ at: s.orders.pickupAt, auto: s.orders.pickupAtAuto, createdAt: s.orders.createdAt }).from(s.orders).where(eq(s.orders.id, orderId));
  // The ready time follows the lines that stand, counted from when the laundry was taken in; a time the buyer asked for stays.
  const ready = nextReadyAt({ at: order!.at, auto: order!.auto }, order!.createdAt, rows.map((r) => r.hours));
  await tx.update(s.orders).set({ finalTotal: total, pickupAt: ready.at, pickupAtAuto: ready.auto, updatedAt: new Date() }).where(eq(s.orders.id, orderId));
  return total;
}

/**
 * Takes one line off the bill: what left the shelf for it comes back at the cost it left with, and the row stays as cancelled (stock
 * movements point at it, and a replayed request compares the first batch of lines). The caller holds the bill's lock. A line of a
 * product that keeps no stock has no movement to reverse and is only marked.
 */
export async function returnLineToStock(tx: Transaction, storeId: string, itemId: string, userId: string, reason: string) {
  // A menu line took several ingredients; each of them comes back, in product order like every stock change.
  const out = await tx.select({ movement: s.stockMovements }).from(s.stockMovements)
    .where(and(eq(s.stockMovements.orderItemId, itemId), eq(s.stockMovements.kind, 'keluar')))
    .orderBy(asc(s.stockMovements.productId));
  if (out.length > 0) {
    // Stock rows are locked by whoever changes them; a second lock on a row this request already holds costs nothing.
    await tx.select({ id: s.productStock.productId }).from(s.productStock)
      .where(inArray(s.productStock.productId, out.map((o) => o.movement.productId))).orderBy(asc(s.productStock.productId)).for('update');
    for (const { movement } of out) {
      await tx.insert(s.stockMovements).values({
        storeId, productId: movement.productId, kind: 'penyesuaian', quantity: trimDecimal(movement.quantity).replace('-', ''),
        value: -movement.value, reason, recordedBy: userId,
      });
    }
  }
  await tx.update(s.orderItems).set({ status: 'dibatalkan', finalQuantity: '0', finalSubtotal: 0 }).where(eq(s.orderItems.id, itemId));
}

/** Prices and checks the lines, writes them on the bill under the request's key and takes them out of stock. */
async function putOnBill(tx: Transaction, order: typeof s.orders.$inferSelect, userId: string, today: string, key: string, items: ItemsBody['items']) {
  const lines = await priceLines(tx, order.storeId, today, items);
  await checkShelf(tx, lines);
  const rows = await tx.insert(s.orderItems)
    .values(lines.map(({ tracksStock: _tracks, content: _content, serviceDurationHours: _dur, ...line }) => ({ ...line, orderId: order.id, addKey: key })))
    .returning({ id: s.orderItems.id });
  await takeFromStock(tx, order, userId, rows.map((r) => r.id));
  await recomputeBillTotal(tx, order.id);
}

/**
 * Closes an open bill as cancelled: every line that still stands goes back to stock. A refusal is returned rather than thrown, so the
 * audit row of the refused attempt is kept (rule 4), as `voidSale` does.
 */
async function cancelBill(tx: Transaction, request: FastifyRequest, now: Date) {
  const { orderId } = request.params as { orderId: string };
  const { reason } = request.body as ReasonBody;
  const { store, userId } = context(request);
  const audit = (result: 'berhasil' | 'ditolak', detail: Record<string, unknown>) => tx.insert(s.auditLogs).values({
    actorUserId: userId, actorRole: store.role, action: BILL_CANCEL_ACTION, result, category: 'keuangan', storeId: store.storeId,
    objectType: 'pesanan', objectId: orderId, reason, detail,
  });
  const refuse = async (status: number, code: string, answer: string) => {
    await audit('ditolak', { code });
    return new Refused(status, code, answer);
  };

  const [order] = await tx.select().from(s.orders)
    .where(and(eq(s.orders.id, orderId), eq(s.orders.storeId, store.storeId), eq(s.orders.source, 'kasir'))).for('update');
  if (!order) return refuse(404, 'bill_tidak_ada', 'Bill tidak ditemukan.');
  if (order.status !== 'bill_terbuka') return refuse(409, 'bill_sudah_ditutup', 'Bill ini sudah dibayar atau dibatalkan.');

  const standing = await tx.select({ id: s.orderItems.id, productId: s.orderItems.productId }).from(s.orderItems)
    .where(and(eq(s.orderItems.orderId, orderId), eq(s.orderItems.status, 'tersedia')));
  const products = [...new Set(standing.map((i) => i.productId).filter((id): id is string => id !== null))];
  if (products.length > 0) {
    // In product order, like everyone who changes stock.
    await tx.select({ id: s.productStock.productId }).from(s.productStock)
      .where(inArray(s.productStock.productId, products)).orderBy(asc(s.productStock.productId)).for('update');
  }
  for (const { id } of standing) await returnLineToStock(tx, store.storeId, id, userId, `Bill Kasir #${order.number} dibatalkan: ${reason}`);
  await tx.update(s.orders).set({ status: 'dibatalkan', cancelledBy: 'pedagang', cancelReason: reason, updatedAt: now })
    .where(eq(s.orders.id, orderId));
  await audit('berhasil', { number: String(order.number), lines: standing.length, total: order.finalTotal });
  return view(tx, store, orderId);
}

export function posBillHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`POST ${M}/pos-bills`]: async (request, reply) => {
      const body = request.body as OpenBody;
      const key = request.headers['idempotency-key'] as string;
      const { store, userId } = context(request);
      let repeated = false;
      const bill = await inStore(deps, request, reply, async (tx, today) => {
        // Counting the open bills and writing the new one happen under one lock per store, so five at once cannot all fit.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kasir-bill:${store.storeId}`}, 0))`);
        const [earlier] = await tx.select({ id: s.orders.id }).from(s.orders)
          .where(and(eq(s.orders.storeId, store.storeId), eq(s.orders.idempotencyKey, key)));
        if (earlier) {
          const existing = await view(tx, store, earlier.id);
          const asKey = (productId: string | null, unitId: string | null, quantity: string) => `${productId}:${unitId}:${parseQuantity(quantity)}`;
          // Only the first batch (lines written under this key) is compared: goods added or cancelled later are not a different request.
          const first = await tx.select({ productId: s.orderItems.productId, unitId: s.orderItems.unitId, quantity: s.orderItems.requestedQuantity })
            .from(s.orderItems).where(and(eq(s.orderItems.orderId, earlier.id), eq(s.orderItems.addKey, key)));
          const before = first.map((i) => asKey(i.productId, i.unitId, i.quantity)).sort().join();
          const after = body.items.map((i) => asKey(i.productId, i.unitId, i.quantity)).sort().join();
          if (existing.source !== 'kasir' || existing.buyerName !== body.buyerName || before !== after) {
            throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk bill lain. Muat ulang lalu coba lagi.');
          }
          repeated = true;
          return existing;
        }

        const [{ open }] = await tx.select({ open: sql<number>`count(*)::int` }).from(s.orders).where(and(
          eq(s.orders.storeId, store.storeId), eq(s.orders.source, 'kasir'), eq(s.orders.status, 'bill_terbuka'))) as [{ open: number }];
        if (open >= MAX_OPEN_BILLS) {
          throw new Refused(429, 'bill_penuh', `Bill terbuka sudah ${MAX_OPEN_BILLS}. Bayar atau batalkan salah satu dulu.`);
        }
        const now = deps.now();
        // A bill is one transaction of the month, counted when it is opened; goods added later are not new ones.
        if (!(await storeCanTakeOrder(tx, store.storeId, now))) {
          throw new Refused(409, 'transaksi_penuh', 'Batas transaksi bulan ini sudah penuh. Naikkan paket untuk menambah, atau tunggu bulan depan.');
        }
        const lines = await priceLines(tx, store.storeId, today, body.items);
        await checkShelf(tx, lines);
        const total = sumRupiah(lines.map((l) => l.finalSubtotal));
        const pickupAt = estimateReadyAt(now, lines.map((l) => l.serviceDurationHours));
        // The database wants a final total on any order that is not new; it is kept equal to the estimate while the bill is open.
        const [order] = await tx.insert(s.orders).values({
          storeId: store.storeId, buyerName: body.buyerName, buyerPhone: '-', source: 'kasir', status: 'bill_terbuka',
          pickupAt, pickupAtAuto: pickupAt !== null, itemPieceCount: body.itemPieceCount ?? null,
          estimatedTotal: total, finalTotal: total, trackingTokenHash: hashSessionToken(crypto.randomUUID()),
          idempotencyKey: key, createdAt: now, updatedAt: now,
        }).returning();
        const rows = await tx.insert(s.orderItems)
          .values(lines.map(({ tracksStock: _tracks, content: _content, serviceDurationHours: _dur, ...line }) => ({ ...line, orderId: order!.id, addKey: key })))
          .returning({ id: s.orderItems.id });
        await takeFromStock(tx, order!, userId, rows.map((r) => r.id));
        await recomputeBillTotal(tx, order!.id);
        return view(tx, store, order!.id);
      });
      if (reply.sent || !bill || typeof bill !== 'object' || !('id' in bill)) return bill;
      reply.status(repeated ? 200 : 201);
      return bill;
    },

    [`GET ${M}/pos-bills`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store } = context(request);
      const rows = await tx.select().from(s.orders).where(and(
        eq(s.orders.storeId, store.storeId), eq(s.orders.source, 'kasir'), eq(s.orders.status, 'bill_terbuka')))
        .orderBy(asc(s.orders.createdAt), asc(s.orders.number));
      return { items: await views(tx, store, rows), max: MAX_OPEN_BILLS };
    }),

    [`POST ${M}/pos-bills/:orderId/items`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { orderId } = request.params as { orderId: string };
      const { items } = request.body as ItemsBody;
      const key = request.headers['idempotency-key'] as string;
      const { store, userId } = context(request);
      const order = await lockBill(tx, store.storeId, orderId);
      // The same request again: its lines are already on the bill.
      const [done] = await tx.select({ id: s.orderItems.id }).from(s.orderItems)
        .where(and(eq(s.orderItems.orderId, orderId), eq(s.orderItems.addKey, key))).limit(1);
      if (done) return view(tx, store, orderId);
      await putOnBill(tx, order, userId, today, key, items);
      return view(tx, store, orderId);
    }),

    [`POST ${M}/pos-bills/:orderId/items/:itemId/cancel`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { orderId, itemId } = request.params as { orderId: string; itemId: string };
      const { store, userId } = context(request);
      const order = await lockBill(tx, store.storeId, orderId);
      const [item] = await tx.select({ id: s.orderItems.id, status: s.orderItems.status }).from(s.orderItems)
        .where(and(eq(s.orderItems.id, itemId), eq(s.orderItems.orderId, orderId)));
      if (!item) throw new Refused(404, 'baris_tidak_ada', 'Barang ini tidak ada di bill.');
      if (item.status !== 'tersedia') throw new Refused(409, 'baris_sudah_dibatalkan', 'Barang ini sudah dibatalkan.');
      await returnLineToStock(tx, store.storeId, itemId, userId, `Bill Kasir #${order.number}: barang dibatalkan`);
      await recomputeBillTotal(tx, orderId);
      return view(tx, store, orderId);
    }),
    [`POST ${M}/pos-bills/:orderId/pay`]: async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const body = request.body as PayBody;
      const key = request.headers['idempotency-key'] as string;
      const { store, userId } = context(request);
      return inStore(deps, request, reply, async (tx, today) => {
        const onCredit = body.paymentChannel === 'bon';
        if (onCredit) assertMayUseBon(store, deps);
        const [order] = await tx.select().from(s.orders)
          .where(and(eq(s.orders.id, orderId), eq(s.orders.storeId, store.storeId), eq(s.orders.source, 'kasir'))).for('update');
        if (!order) throw new Refused(404, 'bill_tidak_ada', 'Bill tidak ditemukan.');
        if (order.status === 'selesai') {
          // Paying again is by state: the same way of paying answers with the bill as it is, another way is refused.
          const [payment] = await tx.select({ channel: s.payments.channel }).from(s.payments).where(eq(s.payments.orderId, orderId));
          const [owedBy] = await tx.select({ customerId: s.receivables.customerId }).from(s.receivables)
            .where(and(eq(s.receivables.orderId, orderId), eq(s.receivables.kind, 'utang')));
          const sameWay = onCredit ? owedBy?.customerId === body.customerId : !owedBy && payment?.channel === body.paymentChannel;
          if (!sameWay) throw new Refused(409, 'kunci_dipakai', 'Bill ini sudah dibayar dengan cara lain. Muat ulang lalu cek lagi.');
          return view(tx, store, orderId);
        }
        if (order.status !== 'bill_terbuka') throw new Refused(409, 'bill_sudah_ditutup', 'Bill ini sudah dibayar atau dibatalkan.');

        const total = await recomputeBillTotal(tx, orderId);
        if (total <= 0) throw new Refused(400, 'bill_kosong', 'Bill ini belum ada barangnya. Tambah barang dulu, atau batalkan bill.');
        if (onCredit) {
          const [used] = await tx.select({ id: s.receivables.id }).from(s.receivables)
            .where(and(eq(s.receivables.storeId, store.storeId), eq(s.receivables.idempotencyKey, key)));
          if (used) throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk bill lain. Muat ulang lalu coba lagi.');
        }
        const now = deps.now();
        // The goods left stock when they were put on the bill, so paying takes none and does not count as a new transaction.
        await recordSalePayment(tx, {
          order, total, channel: body.paymentChannel, customerId: body.customerId, key, today, userId, store, now, deps,
        });
        await tx.update(s.orders).set({ status: 'selesai', completedAt: now, updatedAt: now }).where(eq(s.orders.id, orderId));
        return view(tx, store, orderId);
      });
    },
    [`POST ${M}/pos-bills/:orderId/cancel`]: async (request, reply) => {
      const outcome = await inStore(deps, request, reply, (tx) => cancelBill(tx, request, deps.now()));
      return outcome instanceof Refused ? fail(reply, outcome.status, outcome.code, outcome.answer) : outcome;
    },
  };
}

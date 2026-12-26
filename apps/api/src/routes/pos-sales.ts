import { schema as s, storeCanTakeOrder } from '@bakulanku/db';
import { estimateReadyAt, parseQuantity, sumRupiah, type apiSchema } from '@bakulanku/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { hashSessionToken } from '../session';
import type { Handler } from './auth';
import { view, views } from './merchant-orders';
import { takeFromStock } from './pickups';
import { fail } from './errors';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';
import { type SaleBody, WALK_IN_BUYER, priceLines, checkShelf } from './pos-sale-pricing';
import { assertMayUseBon, recordSalePayment } from './pos-sale-payment';
import { voidSale } from './pos-sale-void';

/** The till: selling, paying and voiding. Pricing, payment and voiding live in `pos-sale-*.ts`. */
export function posSaleHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`POST ${M}/pos-sales`]: async (request, reply) => {
      const body = request.body as SaleBody;
      const key = request.headers['idempotency-key'] as string;
      const { store, userId } = context(request);
      let repeated = false;
      const sale = await inStore(deps, request, reply, async (tx, today) => {
        const onCredit = body.paymentChannel === 'bon';
        if (onCredit) assertMayUseBon(store, deps);
        // The same request arriving twice at once: the second waits and finds the first one's sale.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kasir:${store.storeId}:${key}`}, 0))`);
        const [earlier] = await tx.select({ id: s.orders.id }).from(s.orders)
          .where(and(eq(s.orders.storeId, store.storeId), eq(s.orders.idempotencyKey, key)));
        if (earlier) {
          const existing = await view(tx, store, earlier.id);
          const asKey = (productId: string | null, unitId: string | null, quantity: string) => `${productId}:${unitId}:${parseQuantity(quantity)}`;
          const before = existing.items.map((i) => asKey(i.productId, i.unitId, i.requestedQuantity)).sort().join();
          const after = body.items.map((i) => asKey(i.productId, i.unitId, i.quantity)).sort().join();
          const [paid] = await tx.select({ channel: s.payments.channel }).from(s.payments).where(eq(s.payments.orderId, earlier.id));
          const [owedBy] = await tx.select({ customerId: s.receivables.customerId }).from(s.receivables)
            .where(and(eq(s.receivables.orderId, earlier.id), eq(s.receivables.kind, 'utang')));
          const sameWay = onCredit ? owedBy?.customerId === body.customerId : !owedBy && (!paid || paid.channel === body.paymentChannel);
          if (existing.source !== 'kasir' || before !== after || !sameWay) {
            throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk penjualan lain. Muat ulang lalu coba lagi.');
          }
          repeated = true;
          return existing;
        }

        const now = deps.now();
        const lines = await priceLines(tx, store.storeId, today, body.items);
        await checkShelf(tx, lines);
        const total = sumRupiah(lines.map((l) => l.finalSubtotal));
        // Sales at the stall count toward the month's transactions with the online orders (Pemula: 100). Takes the store's lock.
        if (!(await storeCanTakeOrder(tx, store.storeId, deps.now()))) {
          throw new Refused(409, 'transaksi_penuh', 'Batas transaksi bulan ini sudah penuh. Naikkan paket untuk menambah, atau tunggu bulan depan.');
        }
        const pickupAt = estimateReadyAt(now, lines.map((l) => l.serviceDurationHours));
        const [order] = await tx.insert(s.orders).values({
          storeId: store.storeId, buyerName: WALK_IN_BUYER, buyerPhone: '-', source: 'kasir', status: 'selesai',
          pickupAt, pickupAtAuto: pickupAt !== null, itemPieceCount: body.itemPieceCount ?? null,
          estimatedTotal: total, finalTotal: total, trackingTokenHash: hashSessionToken(crypto.randomUUID()),
          idempotencyKey: key, createdAt: now, completedAt: now, updatedAt: now,
        }).returning();
        await tx.insert(s.orderItems).values(lines.map(({ tracksStock: _tracks, content: _content, serviceDurationHours: _dur, ...line }) => ({ ...line, orderId: order!.id })));
        await recordSalePayment(tx, {
          order: order!, total, channel: body.paymentChannel, customerId: body.customerId, key, today, userId, store, now, deps,
        });
        await takeFromStock(tx, order!, userId);
        return view(tx, store, order!.id);
      });
      // A refusal has already been answered by `inStore`; only a finished sale reaches here as a plain object.
      if (reply.sent || !sale || typeof sale !== 'object' || !('id' in sale)) return sale;
      reply.status(repeated ? 200 : 201);
      return sale;
    },

    [`GET ${M}/pos-sales`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { date = today } = request.query as z.infer<typeof apiSchema.posSalesQuery>;
      const { store } = context(request);
      const [row] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, store.storeId));
      // The day is the store's own, not the server's: a sale at 23:30 belongs to that evening. It is the day the money came in
      // (`completedAt`; the same instant as `createdAt` for a plain sale), so a bill opened yesterday and paid today is today's.
      // An open bill, or one cancelled before it was paid, has no `completedAt` and is never listed.
      const rows = await tx.select().from(s.orders).where(and(
        eq(s.orders.storeId, store.storeId), eq(s.orders.source, 'kasir'),
        sql`(${s.orders.completedAt} at time zone ${row!.timezone})::date = ${date}::date`))
        .orderBy(desc(s.orders.completedAt), desc(s.orders.number)).limit(300);
      const kept = rows.filter((o) => o.status === 'selesai');
      return { date, items: await views(tx, store, rows), total: sumRupiah(kept.map((o) => o.finalTotal ?? 0)) };
    }),

    [`POST ${M}/pos-sales/:orderId/void`]: async (request, reply) => {
      const outcome = await inStore(deps, request, reply, (tx) => voidSale(tx, request, deps.now()));
      return outcome instanceof Refused ? fail(reply, outcome.status, outcome.code, outcome.answer) : outcome;
    },
  };
}

export { assertMayUseBon, recordSalePayment } from './pos-sale-payment';
export { checkShelf, priceLines } from './pos-sale-pricing';

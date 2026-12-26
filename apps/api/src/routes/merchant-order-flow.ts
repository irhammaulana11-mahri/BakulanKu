import { schema as s, type Transaction } from '@bakulanku/db';
import { canTransition, orderCancelledMessage, paymentAcceptedMessage, paymentRefusedMessage, readyForDeliveryMessage, readyForPickupMessage, totalConfirmedMessage, type TransitionFacts } from '@bakulanku/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { hashSessionToken as hashToken } from '../session';
import { context, inStore, Refused, type RefusalAudit } from './store-scope';
import { type MerchantOrderDeps, type Order, wrongStatus, lockOrder } from './merchant-order-support';
import { view } from './merchant-order-views';

/** What every merchant order handler needs from the dependencies: the buyer link, the buyer message, and the two ways to change an order. */
export function createOrderFlow(deps: MerchantOrderDeps) {
  const link = (order: Order) => {
    if (!deps.gate || !deps.webUrl || !order.idempotencyKey) return undefined;
    const token = deps.gate.tokenFor(order.storeId, order.idempotencyKey);
    // After "#", so the secret never reaches a server log.
    return hashToken(token) === order.trackingTokenHash
      ? `${new URL(`/pesanan/${order.id}`, deps.webUrl).href}#t=${token}` : undefined;
  };

  /** What the buyer should hear about the order as it now stands. */
  const message = (order: Order, storeName: string) => {
    const base = { storeName, orderNumber: order.code };
    if (order.status === 'dibatalkan') return orderCancelledMessage({ ...base, reason: order.cancelReason ?? undefined });
    if (order.status === 'siap_diambil') {
      // An order paid up front is only prepared after the money is booked, so by now it is paid.
      const ready = { ...base, pickupCode: order.pickupCode!, total: order.finalTotal!, paid: order.paymentMethod === 'qris' };
      return order.deliveryMethod === 'kirim' ? readyForDeliveryMessage(ready) : readyForPickupMessage(ready);
    }
    return totalConfirmedMessage({
      ...base, total: order.finalTotal!, orderUrl: link(order), prepay: order.paymentMethod === 'qris', delivery: order.deliveryMethod === 'kirim',
    });
  };

  /**
   * The store says whether the money of an order paid up front came in. Accepting writes the payment, the cash book, the proof
   * and the status in one transaction (rule 12), so the order is prepared only when the money is booked. A refusal keeps the
   * order waiting and tells the buyer to send proof again. Both are written to the audit log.
   */
  async function judgePayment(request: FastifyRequest, reply: FastifyReply, verdict: { accept: true; channel: 'qris_di_lapak' | 'transfer' } | { accept: false; reason: string }) {
    const { orderId } = request.params as { orderId: string };
    const { store, userId } = context(request);
    let notice: ((storeName: string) => { to: string; text: string; storeId: string; orderId: string }) | undefined;
    let later: { to: string; text: string; storeId: string; orderId: string } | undefined;
    const answer = await inStore(deps, request, reply, async (tx, today) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`bukti:${orderId}`}, 0))`);
      const order = await lockOrder(tx, store.storeId, orderId);
      const audit = (action: string, detail: object) => tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action, category: 'keuangan', storeId: store.storeId,
        objectType: 'pesanan', objectId: order.id, detail,
      });
      if (order.paymentMethod !== 'qris') throw new Refused(409, 'bukan_bayar_di_muka', 'Pesanan ini dibayar saat ambil, bukan di muka.');
      if (order.status !== 'menunggu_bayar') {
        // The answer to an accept that went through may have been lost: give the order again, book nothing.
        if (verdict.accept && order.status !== 'baru' && order.status !== 'konfirmasi_harga' && order.status !== 'dibatalkan') {
          const [paid] = await tx.select({ id: s.payments.id }).from(s.payments).where(and(eq(s.payments.orderId, order.id), eq(s.payments.status, 'lunas')));
          if (paid) return view(tx, store, order.id);
        }
        throw wrongStatus();
      }
      const waiting = await tx.select().from(s.orderProofs).where(and(eq(s.orderProofs.orderId, order.id), eq(s.orderProofs.status, 'menunggu')));
      const facts: TransitionFacts = { paymentProofWaiting: waiting.length > 0 };
      if (waiting.length === 0) {
        throw new Refused(409, 'bukti_belum_ada', 'Pembeli belum mengirim bukti bayar. Minta pembeli mengirim buktinya, atau hubungi lewat WhatsApp.');
      }
      const now = deps.now();
      const decided = { reviewedBy: userId, reviewedAt: now };
      if (verdict.accept) {
        if (!canTransition(order.status, 'disiapkan', 'pedagang', facts)) throw wrongStatus();
        const amount = order.finalTotal ?? 0;
        if (amount <= 0) throw wrongStatus();
        await tx.update(s.orderProofs).set({ status: 'diterima', ...decided }).where(and(eq(s.orderProofs.orderId, order.id), eq(s.orderProofs.status, 'menunggu')));
        await tx.insert(s.payments).values({ storeId: store.storeId, orderId: order.id, channel: verdict.channel, status: 'lunas', amount, paidAt: now });
        await tx.insert(s.cashEntries).values({
          storeId: store.storeId, direction: 'masuk', amount, source: 'pesanan', channel: verdict.channel,
          orderId: order.id, description: `Pesanan #${order.number}`, date: today, recordedBy: userId,
        });
        await tx.update(s.orders).set({ status: 'disiapkan', updatedAt: now }).where(eq(s.orders.id, order.id));
        await audit('pesanan.bayar_diterima', { amount, channel: verdict.channel, proofs: waiting.length });
        notice = (storeName) => ({ to: order.buyerPhone, text: paymentAcceptedMessage({ storeName, orderNumber: order.code }), storeId: store.storeId, orderId: order.id });
      } else {
        await tx.update(s.orderProofs).set({ status: 'ditolak', refusalReason: verdict.reason, ...decided })
          .where(and(eq(s.orderProofs.orderId, order.id), eq(s.orderProofs.status, 'menunggu')));
        await audit('pesanan.bayar_ditolak', { proofs: waiting.length });
        notice = (storeName) => ({ to: order.buyerPhone, text: paymentRefusedMessage({ storeName, orderNumber: order.code, reason: verdict.reason, orderUrl: link(order) }), storeId: store.storeId, orderId: order.id });
      }
      const result = await view(tx, store, order.id);
      if (notice) later = notice(result.storeName);
      return result;
    });
    if (reply.sent) return reply;
    if (later && deps.notify) {
      await deps.notify(later).catch(() => request.log.warn({ orderId }, 'payment notification was not queued'));
    }
    return answer;
  }

  /**
   * Locks the order, applies `change`, answers with the order, then tells the buyer if its status moved.
   * A queue that is down must not undo a decision already made, so it is only logged.
   */
  async function change(request: FastifyRequest, reply: FastifyReply,
    work: (tx: Transaction, order: Order, today: string) => Promise<void>, onRefusal?: RefusalAudit) {
    const { orderId } = request.params as { orderId: string };
    const { store } = context(request);
    let notice: { to: string; text: string; storeId: string; orderId: string } | undefined;
    const answer = await inStore(deps, request, reply, async (tx, today) => {
      const order = await lockOrder(tx, store.storeId, orderId);
      const before = order.status;
      await work(tx, order, today);
      const [after] = await tx.select().from(s.orders).where(eq(s.orders.id, orderId));
      const result = await view(tx, store, orderId);
      if (after!.status !== before && after!.status !== 'disiapkan') {
        notice = { to: after!.buyerPhone, text: message(after!, result.storeName), storeId: store.storeId, orderId };
      }
      return result;
    }, onRefusal && { ...onRefusal, objectId: orderId });
    if (notice && deps.notify) {
      await deps.notify(notice).catch(() => request.log.warn({ orderId }, 'order notification was not queued'));
    }
    return answer;
  }

  return { link, message, judgePayment, change };
}


export type OrderFlow = ReturnType<typeof createOrderFlow>;

import { schema as s } from '@bakulanku/db';
import { acceptedStatus, canTransition, directAcceptBlockers, hasPermission, sumRupiah, type apiSchema } from '@bakulanku/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { trimDecimal } from '../store-time';
import type { Handler } from './auth';
import { context, M, Refused } from './store-scope';
import { type MerchantOrderDeps, type ConfirmBody, unconfirmed, wrongStatus, itemsOf } from './merchant-order-support';
import { stockLevels, productsById } from './merchant-order-views';
import { move, settle, confirmPrice, newPickupCode } from './merchant-order-pricing';
import type { OrderFlow } from './merchant-order-flow';

/** Accepting, pricing, changing the status of and cancelling an order. */
export function statusOrderHandlers(deps: MerchantOrderDeps, flow: OrderFlow): Record<string, Handler> {
  const { change } = flow;
  return {
    [`POST ${M}/orders/:orderId/accept`]: (request, reply) => change(request, reply, async (tx, order) => {
      if (order.status !== 'baru') throw wrongStatus();
      if (!order.phoneConfirmedAt) throw unconfirmed();
      const items = await itemsOf(tx, [order.id]);
      const productIds = [...new Set(items.flatMap((i) => i.productId ?? []))];
      // The same rows, in the same order, as the database's auto-accept locks.
      if (productIds.length) {
        await tx.select({ id: s.productStock.productId }).from(s.productStock)
          .where(inArray(s.productStock.productId, productIds)).orderBy(asc(s.productStock.productId)).for('update');
      }
      const products = await productsById(tx, productIds);
      const blockers = directAcceptBlockers(items.map((i) => ({
        productId: i.productId ?? i.id, kind: products.get(i.productId ?? '')?.kind ?? 'timbang',
        quantity: trimDecimal(i.requestedQuantity), unitContent: i.unitContent,
      })), await stockLevels(tx, productIds));
      if (blockers.some((b) => b.reason === 'perlu_konfirmasi')) {
        throw new Refused(409, 'perlu_konfirmasi', 'Ada barang yang harus ditimbang dulu. Pakai Konfirmasi harga.');
      }
      if (blockers.length) throw new Refused(409, 'stok_kurang', 'Stok tidak cukup. Pakai Konfirmasi harga.');

      await tx.update(s.orderItems)
        .set({ finalQuantity: sql`${s.orderItems.requestedQuantity}`, finalSubtotal: sql`${s.orderItems.estimatedSubtotal}` })
        .where(eq(s.orderItems.orderId, order.id));
      const finalTotal = sumRupiah([...items.map((i) => i.estimatedSubtotal), order.deliveryFee]);
      order.finalTotal = finalTotal;
      await move(tx, order, acceptedStatus(order.paymentMethod), 'pedagang', { finalTotal }, { stockCoversPackagedOrder: true });
    }),

    [`POST ${M}/orders/:orderId/confirm-price`]: (request, reply) => change(request, reply, (tx, order, today) => {
      if (!order.phoneConfirmedAt) throw unconfirmed();
      return confirmPrice(tx, order.storeId, today, order, request.body as ConfirmBody, deps.now());
    }),

    [`POST ${M}/orders/:orderId/items/:itemId/withdraw-substitute`]: (request, reply) =>
      change(request, reply, async (tx, order) => {
        const { itemId } = request.params as { itemId: string };
        const [item] = await tx.select().from(s.orderItems)
          .where(and(eq(s.orderItems.id, itemId), eq(s.orderItems.orderId, order.id)));
        if (order.status !== 'konfirmasi_harga' || item?.approval !== 'menunggu') throw wrongStatus();
        const nothing = { status: 'habis' as const, finalQuantity: '0', finalSubtotal: 0 };
        await tx.update(s.orderItems).set({ ...nothing, approval: 'ditolak' }).where(eq(s.orderItems.id, item.id));
        await tx.update(s.orderItems).set(nothing).where(eq(s.orderItems.id, item.replacesItemId!));
        await settle(tx, order);
      }),

    [`POST ${M}/orders/:orderId/status`]: (request, reply) => change(request, reply, async (tx, order) => {
      const { status } = request.body as z.infer<typeof apiSchema.orderStatusBody>;
      // A repeat after a lost answer.
      if (order.status === status) return;
      if (!canTransition(order.status, status, 'pedagang')) throw wrongStatus();
      const pickupCode = status === 'siap_diambil' ? await newPickupCode(tx, order.storeId, deps.now()) : undefined;
      await move(tx, order, status, 'pedagang', { pickupCode });
    }),

    [`POST ${M}/orders/:orderId/cancel`]: (request, reply) => change(request, reply, async (tx, order, today) => {
      const { reason, noShow } = request.body as z.infer<typeof apiSchema.merchantCancelBody>;
      const { store, userId } = context(request);
      const from = order.status;
      if (noShow && (from === 'baru' || from === 'konfirmasi_harga' || from === 'menunggu_bayar')) {
        throw new Refused(400, 'bukan_tidak_diambil', 'Tanda "tidak diambil" hanya untuk pesanan yang sudah siap atau dibayar.');
      }
      // Money that already came in (an order paid up front) must leave the cash book too: only the owner may reverse it, and it is
      // written here, in the same transaction as the cancellation (cash is append-only, so it is a reversing entry).
      const [paid] = await tx.select({ id: s.payments.id }).from(s.payments)
        .where(and(eq(s.payments.orderId, order.id), eq(s.payments.status, 'lunas')));
      let reversed: string | null = null;
      if (paid) {
        if (!hasPermission(store, 'kas.koreksi')) {
          throw new Refused(403, 'sudah_dibayar', 'Pesanan ini sudah dibayar. Hanya pemilik yang bisa membatalkannya, karena uang yang masuk ikut dikoreksi.');
        }
        const [entry] = await tx.select().from(s.cashEntries).where(and(eq(s.cashEntries.orderId, order.id), eq(s.cashEntries.source, 'pesanan')));
        const [already] = entry ? await tx.select({ id: s.cashEntries.id }).from(s.cashEntries).where(eq(s.cashEntries.reversesId, entry.id)) : [];
        if (entry && !already) {
          await tx.insert(s.cashEntries).values({
            storeId: store.storeId, direction: 'keluar', amount: entry.amount, source: 'koreksi', channel: entry.channel, orderId: order.id,
            reversesId: entry.id, description: `Pesanan #${order.number} dibatalkan`, date: today, recordedBy: userId,
          });
          reversed = entry.id;
        }
      }
      await move(tx, order, 'dibatalkan', 'pedagang', { cancelledBy: 'pedagang', cancelReason: reason });
      if (noShow) await tx.update(s.orders).set({ noShow: true }).where(eq(s.orders.id, order.id));
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: 'pesanan.batalkan', category: 'keuangan', storeId: store.storeId,
        objectType: 'pesanan', objectId: order.id, reason, detail: { from, reversedCashEntry: reversed, noShow },
      });
    }, { action: 'pesanan.batalkan', category: 'keuangan', objectType: 'pesanan',
      reason: (request.body as z.infer<typeof apiSchema.merchantCancelBody>).reason }),
  };
}

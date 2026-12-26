import { schema as s } from '@bakulanku/db';
import { orderReceivedMessage, type apiSchema } from '@bakulanku/shared';
import { and, desc, eq, ne } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { fail } from './errors';
import { context, inStore, M, Refused } from './store-scope';
import { type MerchantOrderDeps, wrongStatus, lockOrder } from './merchant-order-support';
import { views, view } from './merchant-order-views';
import type { OrderFlow } from './merchant-order-flow';

/** Reading orders and sending the buyer the order message again. */
export function listOrderHandlers(deps: MerchantOrderDeps, flow: OrderFlow): Record<string, Handler> {
  const { message } = flow;
  return {
    [`GET ${M}/orders`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.orderQuery>;
      const { store } = context(request);
      const offset = Math.max(0, Number(query.cursor ?? 0) || 0);
      const rows = await tx.select().from(s.orders)
        .where(and(
          eq(s.orders.storeId, store.storeId), query.status ? eq(s.orders.status, query.status) : undefined,
          // An open Kasir bill is not an order to work on: it lives in the bill list of the till.
          ne(s.orders.status, 'bill_terbuka')))
        .orderBy(desc(s.orders.createdAt), desc(s.orders.number)).limit(query.limit).offset(offset);
      return { items: await views(tx, store, rows), nextCursor: rows.length === query.limit ? String(offset + query.limit) : null };
    }),

    [`GET ${M}/orders/:orderId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const order = await view(tx, context(request).store, (request.params as { orderId: string }).orderId);
      // An open Kasir bill is not an order: the till's bill list is where it is read and changed.
      if (order.status === 'bill_terbuka') throw new Refused(404, 'pesanan_tidak_ditemukan', 'Pesanan tidak ditemukan.');
      return order;
    }),

    /**
     * The last message to the buyer did not arrive (the gateway was down for longer than we kept trying): say it again, rebuilt from the
     * order as it now stands. Only for an order whose last message failed, so it cannot be used to send the same text over and over.
     */
    [`POST ${M}/orders/:orderId/resend-message`]: async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const { store } = context(request);
      if (!deps.notify) return fail(reply, 503, 'gangguan', 'Pengiriman WhatsApp sedang tidak tersedia. Coba lagi sebentar lagi.');
      let notice: { to: string; text: string; storeId: string; orderId: string } | undefined;
      const answer = await inStore(deps, request, reply, async (tx) => {
        const order = await lockOrder(tx, store.storeId, orderId);
        if (order.waMessageStatus !== 'gagal') throw new Refused(409, 'tidak_perlu_kirim_ulang', 'Pesan terakhir ke pembeli sudah terkirim atau masih dicoba.');
        const result = await view(tx, store, orderId);
        let text: string | undefined;
        if (order.status === 'baru') {
          if (order.phoneConfirmedAt || !deps.gate || !order.idempotencyKey) throw wrongStatus();
          text = orderReceivedMessage({
            storeName: result.storeName, orderNumber: order.code, total: order.finalTotal ?? order.estimatedTotal, needsConfirmation: true,
            items: result.items.map((i) => ({ name: i.productName, quantity: i.requestedQuantity, unit: i.unit })),
            orderUrl: deps.webUrl
              ? `${new URL(`/pesanan/${order.id}`, deps.webUrl).href}#t=${deps.gate.tokenFor(order.storeId, order.idempotencyKey)}&c=${deps.gate.confirmTokenFor(order.storeId, order.idempotencyKey)}`
              : undefined,
          });
        } else if (order.status === 'dibatalkan' || order.status === 'siap_diambil' || (['konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil'].includes(order.status) && order.finalTotal !== null)) {
          text = message(order, result.storeName);
        }
        if (!text) throw new Refused(409, 'tidak_bisa_kirim_ulang', 'Pesan untuk status pesanan ini tidak bisa dikirim ulang. Hubungi pembeli lewat WhatsApp.');
        // Cleared now, so a second tap cannot queue the same message again; the worker writes the outcome of this one.
        await tx.update(s.orders).set({ waMessageStatus: null, waMessageAt: null }).where(eq(s.orders.id, orderId));
        notice = { to: order.buyerPhone, text, storeId: store.storeId, orderId };
        return { ...result, messageStatus: null };
      });
      if (reply.sent) return reply;
      try {
        await deps.notify(notice!);
      } catch {
        request.log.warn({ orderId }, 'order notification was not queued again');
        return fail(reply, 503, 'gangguan', 'Pesan belum bisa dikirim. Coba lagi sebentar lagi.');
      }
      return answer;
    },
  };
}

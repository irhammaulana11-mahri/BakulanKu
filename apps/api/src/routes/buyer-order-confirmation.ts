import { withContext, schema as s } from '@bakulanku/db';
import { apiSchema, CONFIRMATION_RESEND_WAIT_SECONDS, orderReceivedMessage } from '@bakulanku/shared';
import { eq, sql } from 'drizzle-orm';
import { timingSafeEqual } from 'node:crypto';
import type { z } from 'zod';
import type { Handler } from './auth';
import { fail } from './errors';
import { Refused } from './store-scope';
import { type BuyerOrderDeps, viewOrder } from './buyer-order-support';
import { buyerContext as buyer, ORDER_NOT_FOUND as notFound } from './buyer-order-support';

/** Confirming the phone number of an order, asking for the message again, and cancelling. */
export function confirmOrderHandlers({ db, gate, notify, webUrl }: BuyerOrderDeps): Record<string, Handler> {
  return {
    // The message with the confirmation link did not arrive (the gateway was down, the phone was off): the buyer asks for it again.
    // It goes to the number on the order, never to one the asker names, so asking cannot be used to send a message to anyone else.
    'POST /v1/orders/:orderId/resend-confirmation': async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const own = await withContext(db, buyer(request), async (tx) => {
        const [row] = await tx.select({ storeId: s.orders.storeId, key: s.orders.idempotencyKey, phone: s.orders.buyerPhone, status: s.orders.status, confirmedAt: s.orders.phoneConfirmedAt })
          .from(s.orders).where(eq(s.orders.id, orderId));
        return row ? { ...row, view: await viewOrder(tx, orderId) } : null;
      });
      if (!own?.key || !own.view) return fail(reply, 404, 'pesanan_tidak_ditemukan', notFound);
      if (own.confirmedAt || own.status !== 'baru') return fail(reply, 409, 'sudah_dikonfirmasi', 'Pesanan ini sudah dikonfirmasi, tidak perlu pesan lagi.');
      if (!notify) return fail(reply, 503, 'gangguan', 'Pengiriman WhatsApp sedang tidak tersedia. Coba lagi sebentar lagi.');
      const allowed = await gate.allowResend(orderId);
      if (!allowed.ok) {
        reply.header('retry-after', String(allowed.wait));
        return fail(reply, 429, 'terlalu_sering', allowed.remaining === 0
          ? 'Pesan sudah dikirim ulang beberapa kali. Cek WhatsApp Anda, atau hubungi pedagang.'
          : `Tunggu ${allowed.wait} detik sebelum meminta pesan lagi.`);
      }
      const order = own.view;
      const text = orderReceivedMessage({
        storeName: order.storeName, orderNumber: order.code, total: order.finalTotal ?? order.estimatedTotal, needsConfirmation: true,
        items: order.items.map((i) => ({ name: i.productName, quantity: i.requestedQuantity, unit: i.unit })),
        orderUrl: webUrl
          ? `${new URL(`/pesanan/${order.id}`, webUrl).href}#t=${gate.tokenFor(own.storeId, own.key)}&c=${gate.confirmTokenFor(own.storeId, own.key)}` : undefined,
      });
      try {
        await notify({ to: own.phone, text, storeId: own.storeId, kind: 'pesanan', orderId });
      } catch {
        request.log.warn({ orderId }, 'order confirmation was not queued again');
        return fail(reply, 503, 'gangguan', 'Pesan belum bisa dikirim. Coba lagi sebentar lagi.');
      }
      return { resendAfterSeconds: CONFIRMATION_RESEND_WAIT_SECONDS, remaining: allowed.remaining };
    },

    'POST /v1/orders/:orderId/confirm-phone': async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const { confirmToken } = request.body as z.infer<typeof apiSchema.confirmPhoneBody>;
      try {
        return await withContext(db, buyer(request), async (tx) => {
          const [own] = await tx.select({ storeId: s.orders.storeId, key: s.orders.idempotencyKey }).from(s.orders).where(eq(s.orders.id, orderId));
          if (!own?.key) throw new Error('order not found');
          // The token that only the WhatsApp message carries: the link from the answer that made the order is not enough.
          const expected = Buffer.from(gate.confirmTokenFor(own.storeId, own.key));
          const given = Buffer.from(confirmToken);
          if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
            throw new Refused(403, 'konfirmasi_salah', 'Link konfirmasi tidak cocok. Buka link dari pesan WhatsApp yang kami kirim.');
          }
          await tx.execute(sql`select konfirmasi_nomor_pesanan(${orderId})`);
          return viewOrder(tx, orderId);
        });
      } catch (error) {
        if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
        if (String((error as Error).message) === 'order not found' || String((error as { cause?: { message?: string } }).cause?.message ?? '') === 'order not found') return fail(reply, 404, 'pesanan_tidak_ditemukan', notFound);
        throw error;
      }
    },

    'POST /v1/orders/:orderId/cancel': async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
      try {
        return await withContext(db, buyer(request), async (tx) => {
          await tx.execute(sql`select batalkan_pesanan_pembeli(${orderId}, ${reason})`);
          return viewOrder(tx, orderId);
        });
      } catch (error) {
        const message = String((error as { cause?: { message?: string } }).cause?.message ?? '');
        if (message === 'order not found') return fail(reply, 404, 'pesanan_tidak_ditemukan', notFound);
        if (message === 'order cannot be cancelled by the buyer') {
          return fail(reply, 409, 'tidak_bisa_dibatalkan', 'Pesanan ini sudah tidak bisa dibatalkan. Hubungi pedagang lewat WhatsApp.');
        }
        throw error;
      }
    },
  };
}

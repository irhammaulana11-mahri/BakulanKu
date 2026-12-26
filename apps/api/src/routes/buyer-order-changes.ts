import { storeCanTakeOrder, withContext, schema as s } from '@bakulanku/db';
import { apiSchema, MAX_OPEN_ORDERS_PER_PHONE, NO_SHOW_LIMIT, NO_SHOW_WINDOW_DAYS, orderReceivedMessage, substituteAnsweredMessage, sumRupiah } from '@bakulanku/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { hashSessionToken as hashToken } from '../session';
import { todayIn } from '../store-time';
import type { Handler } from './auth';
import { fail } from './errors';
import { Refused } from './store-scope';
import { type BuyerOrderDeps, viewOrder, priceItems } from './buyer-order-support';
import { buyerContext as buyer, ORDER_NOT_FOUND as notFound } from './buyer-order-support';

/** What the buyer can still change on an open order: answer substitutions, review, add goods. */
export function changeOrderHandlers({ db, gate, now, notify, webUrl }: BuyerOrderDeps): Record<string, Handler> {
  return {
    'POST /v1/orders/:orderId/substitutions': async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const { answers } = request.body as z.infer<typeof apiSchema.substitutionBody>;
      let notice: { to: string; text: string } | undefined;
      try {
        const order = await withContext(db, buyer(request), async (tx) => {
          const before = await viewOrder(tx, orderId);
          if (!before) throw new Refused(404, 'pesanan_tidak_ditemukan', notFound);
          let changed = false;
          for (const { itemId, approve } of answers) {
            const item = before.items.find((i) => i.id === itemId && i.replacesItemId !== null);
            if (!item) throw new Refused(404, 'tawaran_tidak_ditemukan', 'Tawaran pengganti tidak ditemukan.');
            // The same answer again is a repeat after a lost reply.
            if (item.approval !== 'menunggu') {
              if (item.approval === (approve ? 'disetujui' : 'ditolak')) continue;
              throw new Refused(409, 'sudah_dijawab', 'Tawaran ini sudah dijawab. Hubungi pedagang kalau mau mengubahnya.');
            }
            await tx.execute(sql`select jawab_pengganti(${itemId}, ${approve})`);
            changed = true;
          }
          const after = (await viewOrder(tx, orderId))!;
          if (changed && after.status !== 'konfirmasi_harga') {
            const [store] = await tx.select({ phone: s.stores.phone }).from(s.stores)
              .innerJoin(s.orders, eq(s.orders.storeId, s.stores.id)).where(eq(s.orders.id, orderId));
            if (store) {
              notice = { to: store.phone, text: substituteAnsweredMessage({
                orderNumber: `#${after.number}`, buyerName: after.buyerName,
                total: after.status === 'dibatalkan' ? null : after.finalTotal,
              }) };
            }
          }
          return after;
        });
        if (notice && notify) {
          await notify(notice).catch(() => request.log.warn({ orderId }, 'substitute notification was not queued'));
        }
        return order;
      } catch (error) {
        if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
        const message = String((error as { cause?: { message?: string } }).cause?.message ?? '');
        if (message === 'order is not waiting for an answer' || message === 'substitute is already answered') {
          return fail(reply, 409, 'status_tidak_cocok', 'Pesanan ini sudah berubah. Muat ulang halaman.');
        }
        throw error;
      }
    },

    // One rating per order, upsertable; only once "selesai" so a rating always reflects a real transaction.
    'POST /v1/orders/:orderId/review': async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const { rating, comment } = request.body as z.infer<typeof apiSchema.storeReviewBody>;
      try {
        return await withContext(db, buyer(request), async (tx) => {
          const [own] = await tx.select({ storeId: s.orders.storeId, status: s.orders.status }).from(s.orders).where(eq(s.orders.id, orderId));
          if (!own) throw new Refused(404, 'pesanan_tidak_ditemukan', notFound);
          if (own.status !== 'selesai') throw new Refused(409, 'pesanan_belum_selesai', 'Beri rating setelah pesanan ini selesai.');
          await tx.insert(s.storeReviews).values({ storeId: own.storeId, orderId, rating, comment: comment ?? null })
            .onConflictDoUpdate({ target: s.storeReviews.orderId, set: { rating, comment: comment ?? null, updatedAt: now() } });
          return (await viewOrder(tx, orderId))!;
        });
      } catch (error) {
        if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
        throw error;
      }
    },

    'POST /v1/orders/:orderId/add-on': async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const body = request.body as z.infer<typeof apiSchema.addOnBody>;
      const parent = (await withContext(db, buyer(request), (tx) => tx.select().from(s.orders).where(eq(s.orders.id, orderId))))[0];
      if (!parent) return fail(reply, 404, 'pesanan_tidak_ditemukan', notFound);
      if (!parent.phoneConfirmedAt) return fail(reply, 409, 'nomor_belum_dikonfirmasi', 'Konfirmasi dulu pesanan Anda dengan tombol "Ya, ini pesanan saya", baru bisa menambah barang.');
      const [store] = await withContext(db, {}, (tx) => tx.select().from(s.stores).where(and(eq(s.stores.id, parent.storeId), eq(s.stores.status, 'aktif'))));
      if (!store) return fail(reply, 404, 'toko_tidak_ditemukan', 'Toko tidak ditemukan atau sedang tidak aktif.');
      const key = crypto.randomUUID();
      const trackingToken = gate.tokenFor(store.id, key);
      const trackingTokenHash = hashToken(trackingToken);
      try {
        const made = await withContext(db, { orderTokenHash: trackingTokenHash, userId: request.session?.user.id }, async (tx) => {
          if (!store.acceptsOnlineOrders) throw new Refused(409, 'toko_tidak_menerima', 'Toko ini sedang tidak menerima pesanan online. Hubungi pedagang lewat WhatsApp.');
          const limit = (await tx.execute<{ r: string | null }>(sql`select batas_pesanan_nomor(${store.id}, ${parent.buyerPhone}, ${MAX_OPEN_ORDERS_PER_PHONE},
            ${NO_SHOW_LIMIT}, ${NO_SHOW_WINDOW_DAYS}, ${now().toISOString()}::timestamptz) as r`)).rows[0]?.r;
          if (limit === 'diblokir') throw new Refused(403, 'nomor_diblokir', 'Toko ini tidak bisa menerima pesanan dari nomor ini. Silakan hubungi pedagang lewat WhatsApp.');
          const lines = await priceItems(tx, store.id, todayIn(store.timezone, now()), body.items);
          if (!(await storeCanTakeOrder(tx, store.id, now()))) {
            throw new Refused(409, 'pesanan_penuh', 'Pesanan online toko ini sudah penuh bulan ini. Silakan hubungi pedagang lewat WhatsApp.');
          }
          const [created] = await tx.insert(s.orders).values({
            storeId: store.id, buyerUserId: request.session?.user.id ?? null, buyerName: parent.buyerName, buyerPhone: parent.buyerPhone, source: parent.source,
            paymentMethod: parent.paymentMethod, pickupAt: parent.pickupAt, note: body.note, parentOrderId: parent.id,
            // Goes out with the first order, to the same place; the fee was charged once, on the first order.
            deliveryMethod: parent.deliveryMethod, deliveryAddress: parent.deliveryAddress, deliveryLatitude: parent.deliveryLatitude,
            deliveryLongitude: parent.deliveryLongitude, deliveryDistanceKm: parent.deliveryDistanceKm, deliveryFee: 0,
            estimatedTotal: sumRupiah(lines.map((l) => l.estimatedSubtotal)), trackingTokenHash, idempotencyKey: key, createdAt: now(),
          }).returning({ id: s.orders.id });
          await tx.insert(s.orderItems).values(lines.map((line) => ({ ...line, orderId: created!.id })));
          await tx.execute(sql`select terima_otomatis_pesanan(${created!.id})`);
          return (await viewOrder(tx, created!.id))!;
        });
        if (notify) {
          const text = orderReceivedMessage({
            storeName: store.name, orderNumber: made.code, total: made.finalTotal ?? made.estimatedTotal, accepted: made.status !== 'baru', prepay: made.status === 'menunggu_bayar',
            items: made.items.map((i) => ({ name: i.productName, quantity: i.requestedQuantity, unit: i.unit })),
            orderUrl: webUrl ? `${new URL(`/pesanan/${made.id}`, webUrl).href}#t=${trackingToken}` : undefined,
          });
          await notify({ to: parent.buyerPhone, text: `Tambahan untuk pesanan ${parent.code}.\n\n${text}`, storeId: store.id, kind: 'pesanan', orderId: made.id })
            .catch(() => request.log.warn({ orderId: made.id }, 'add-on confirmation was not queued'));
        }
        reply.status(201);
        return { order: made, trackingToken };
      } catch (error) {
        if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
        const message = String((error as { cause?: { message?: string } }).cause?.message ?? '');
        if (/too many add-ons/.test(message)) return fail(reply, 409, 'tambahan_penuh', 'Pesanan ini sudah menerima 3 tambahan. Buat pesanan baru setelah yang ini selesai.');
        if (/too far along|cannot take an add-on/.test(message)) return fail(reply, 409, 'tidak_bisa_ditambah', 'Pesanan ini sudah tidak bisa ditambah. Buat pesanan baru.');
        throw error;
      }
    },
  };
}

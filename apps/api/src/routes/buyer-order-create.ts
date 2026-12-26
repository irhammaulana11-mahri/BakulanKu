import { storeCanTakeOrder, withContext, schema as s } from '@bakulanku/db';
import { distanceKm, estimateReadyAt, MAX_OPEN_ORDERS_PER_PHONE, NO_SHOW_LIMIT, NO_SHOW_WINDOW_DAYS, orderReceivedMessage, sumRupiah } from '@bakulanku/shared';
import { and, eq, sql } from 'drizzle-orm';
import { hashSessionToken as hashToken } from '../session';
import { todayIn } from '../store-time';
import type { Handler } from './auth';
import { fail } from './errors';
import { Refused } from './store-scope';
import { type BuyerOrderDeps, type OrderBody, PICKUP_GRACE_MS, viewOrder, priceItems, sameRequest } from './buyer-order-support';

/** Placing an order at a store, without an account. */
export function createOrderHandlers({ db, gate, now, notify, webUrl }: BuyerOrderDeps): Record<string, Handler> {
  return {
    'POST /v1/stores/:slug/orders': async (request, reply) => {
      const { slug } = request.params as { slug: string };
      const body = request.body as OrderBody;
      const idempotencyKey = request.headers['idempotency-key'] as string;
      const [store] = await withContext(db, {}, (tx) => tx.select().from(s.stores)
        .where(and(eq(s.stores.slug, slug), eq(s.stores.status, 'aktif'))));
      if (!store) return fail(reply, 404, 'toko_tidak_ditemukan', 'Toko tidak ditemukan atau sedang tidak aktif.');

      const trackingToken = gate.tokenFor(store.id, idempotencyKey);
      const trackingTokenHash = hashToken(trackingToken);
      const context = { orderTokenHash: trackingTokenHash, userId: request.session?.user.id };

      let fresh = false;
      try {
        const order = await withContext(db, context, async (tx) => {
          // The same request arriving twice at once: the second waits and finds the first one's order.
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`link:${trackingTokenHash}`}, 0))`);
          const [earlier] = await tx.select({ id: s.orders.id, phone: s.orders.buyerPhone }).from(s.orders)
            .where(eq(s.orders.trackingTokenHash, trackingTokenHash));
          if (earlier) {
            const existing = (await viewOrder(tx, earlier.id))!;
            if (!sameRequest(existing, body.buyerPhone, earlier.phone, body)) {
              throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk pesanan lain. Muat ulang lalu coba lagi.');
            }
            return existing;
          }

          if (!store.acceptsOnlineOrders) {
            throw new Refused(409, 'toko_tidak_menerima', 'Toko ini sedang tidak menerima pesanan online. Hubungi pedagang lewat WhatsApp.');
          }
          const explicitPickupAt = body.pickupAt ? new Date(body.pickupAt) : null;
          if (explicitPickupAt && explicitPickupAt.getTime() < now().getTime() - PICKUP_GRACE_MS) {
            throw new Refused(400, 'waktu_ambil_lewat', 'Waktu ambil sudah lewat. Pilih waktu lain.');
          }
          // Asked of every number first, so the answers below do not tell a stranger the state of a number.
          if (!(await gate.allow(body.buyerPhone))) {
            throw new Refused(429, 'terlalu_sering', 'Nomor ini sudah banyak memesan. Coba lagi satu jam lagi, atau hubungi pedagang.');
          }
          // Orders of one number at one store are counted one at a time, so parallel requests cannot pass the limit together.
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`batas:${store.id}:${body.buyerPhone}`}, 0))`);
          // What this number may do at this store: blocked, too many open orders, or must pay up front after no-shows.
          const limit = (await tx.execute<{ r: string | null }>(sql`select batas_pesanan_nomor(${store.id}, ${body.buyerPhone}, ${MAX_OPEN_ORDERS_PER_PHONE},
            ${NO_SHOW_LIMIT}, ${NO_SHOW_WINDOW_DAYS}, ${now().toISOString()}::timestamptz) as r`)).rows[0]?.r;
          if (limit === 'diblokir') {
            throw new Refused(403, 'nomor_diblokir', 'Toko ini tidak bisa menerima pesanan dari nomor ini. Silakan hubungi pedagang lewat WhatsApp.');
          }
          if (limit === 'terlalu_banyak_terbuka') {
            throw new Refused(429, 'terlalu_banyak_terbuka', 'Anda masih punya beberapa pesanan yang belum selesai di toko ini. Selesaikan atau batalkan dulu, lalu pesan lagi.');
          }
          if (limit === 'wajib_bayar_di_muka' && body.paymentMethod !== 'qris'
              && (await tx.execute<{ ok: boolean }>(sql`select toko_bisa_bayar_di_muka(${store.id}) as ok`)).rows[0]?.ok) {
            throw new Refused(409, 'wajib_bayar_di_muka', 'Untuk pesanan berikutnya di toko ini, mohon pilih "Bayar di muka" karena ada pesanan sebelumnya yang tidak diambil.');
          }
          const storeTakesPrepayment = (await tx.execute<{ ok: boolean }>(sql`select toko_bisa_bayar_di_muka(${store.id}) as ok`)).rows[0]?.ok === true;
          // A delivery order can only be prepaid, so do not send the buyer to "bayar saat ambil" (it is refused for delivery).
          const noPrepayForDelivery = new Refused(409, 'bayar_di_muka_belum_tersedia',
            'Toko ini belum bisa menerima bayar di muka, jadi pesanan kirim belum bisa dibuat. Pilih ambil sendiri, atau hubungi pedagang lewat WhatsApp.');
          if (body.paymentMethod === 'qris' && !storeTakesPrepayment) {
            throw body.delivery.method === 'kirim'
              ? noPrepayForDelivery
              : new Refused(409, 'bayar_di_muka_belum_tersedia', 'Toko ini belum bisa menerima bayar di muka. Pilih bayar saat ambil, atau hubungi pedagang.');
          }
          // Delivery (CR gratis ongkir): the fee and distance are frozen here, never recomputed from the store's live settings later.
          let deliveryDistanceKm: number | null = null;
          let deliveryFee = 0;
          if (body.delivery.method === 'kirim') {
            if (!store.deliveryEnabled) {
              throw new Refused(409, 'pengiriman_tidak_tersedia', 'Toko ini belum menerima pesanan kirim. Pilih ambil sendiri, atau hubungi pedagang lewat WhatsApp.');
            }
            const computedDistanceKm = distanceKm(
              { latitude: Number(store.latitude), longitude: Number(store.longitude) },
              { latitude: body.delivery.latitude!, longitude: body.delivery.longitude! },
            );
            const radiusKm = Number(store.deliveryRadiusKm);
            if (computedDistanceKm > radiusKm) {
              throw new Refused(409, 'di_luar_jangkauan_kirim', `Alamat ini di luar jangkauan kirim toko (maksimal ${radiusKm} km).`);
            }
            const completedHere = (await tx.execute<{ r: number }>(sql`select riwayat_selesai_pembeli(${store.id}, ${body.buyerPhone}) as r`)).rows[0]?.r ?? 0;
            if (completedHere <= 3 && body.paymentMethod !== 'qris') {
              if (!storeTakesPrepayment) throw noPrepayForDelivery;
              throw new Refused(409, 'wajib_bayar_dimuka_pelanggan_baru', 'Pelanggan baru wajib bayar di muka untuk pesanan kirim. Pilih "Bayar di muka", atau ambil sendiri.');
            }
            deliveryDistanceKm = computedDistanceKm;
            deliveryFee = store.deliveryFee;
          }
          const lines = await priceItems(tx, store.id, todayIn(store.timezone, now()), body.items);
          const pickupAt = explicitPickupAt ?? estimateReadyAt(now(), lines.map((l) => l.serviceDurationHours));
          // Takes the store's lock on limited plans until this transaction ends.
          if (!(await storeCanTakeOrder(tx, store.id, now()))) {
            throw new Refused(409, 'pesanan_penuh', 'Pesanan online toko ini sudah penuh bulan ini. Silakan hubungi pedagang lewat WhatsApp.');
          }

          const [created] = await tx.insert(s.orders).values({
            storeId: store.id, buyerUserId: request.session?.user.id, buyerName: body.buyerName,
            buyerPhone: body.buyerPhone, source: body.source, paymentMethod: body.paymentMethod, pickupAt, pickupAtAuto: explicitPickupAt === null && pickupAt !== null, note: body.note,
            deliveryMethod: body.delivery.method,
            deliveryAddress: body.delivery.method === 'kirim' ? body.delivery.address! : null,
            deliveryLatitude: body.delivery.method === 'kirim' ? body.delivery.latitude!.toFixed(6) : null,
            deliveryLongitude: body.delivery.method === 'kirim' ? body.delivery.longitude!.toFixed(6) : null,
            deliveryDistanceKm: deliveryDistanceKm === null ? null : deliveryDistanceKm.toFixed(2),
            deliveryFee,
            estimatedTotal: sumRupiah([...lines.map((l) => l.estimatedSubtotal), deliveryFee]), trackingTokenHash, idempotencyKey,
            createdAt: now(),
          }).returning({ id: s.orders.id });
          await tx.insert(s.orderItems).values(lines.map(({ serviceDurationHours: _dur, ...line }) => ({ ...line, orderId: created!.id })));
          // The database decides: only if the store allows it, all goods are packaged and stock covers them.
          await tx.execute(sql`select terima_otomatis_pesanan(${created!.id})`);
          fresh = true;
          return (await viewOrder(tx, created!.id))!;
        });
        // Once, for a new order only: a retry of the same request must not send the buyer a second message. A queue that is down
        // must not undo an order that was taken, so it is only logged.
        if (fresh && notify) {
          const text = orderReceivedMessage({
            storeName: store.name, orderNumber: order.code, total: order.finalTotal ?? order.estimatedTotal,
            accepted: order.status !== 'baru', prepay: order.status === 'menunggu_bayar', needsConfirmation: !order.phoneConfirmed,
            items: order.items.map((i) => ({ name: i.productName, quantity: i.requestedQuantity, unit: i.unit })),
            trackPageUrl: webUrl ? new URL('/lacak', webUrl).href : undefined,
            orderUrl: webUrl ? `${new URL(`/pesanan/${order.id}`, webUrl).href}#t=${trackingToken}${order.phoneConfirmed ? '' : `&c=${gate.confirmTokenFor(store.id, idempotencyKey)}`}` : undefined,
          });
          await notify({ to: body.buyerPhone, text, storeId: store.id, kind: 'pesanan', orderId: order.id })
            .catch(() => request.log.warn({ orderId: order.id }, 'order confirmation was not queued'));
        }
        reply.status(201);
        return { order, trackingToken };
      } catch (error) {
        if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
        throw error;
      }
    },
  };
}

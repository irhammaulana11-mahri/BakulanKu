/**
 * C12 + T18: ordering without an account, following the order by its secret link, cancelling it.
 * Everything runs in the buyer's database context; prices are always read here, never accepted.
 */
import { storeCanTakeOrder, withContext, schema as s, type Database, type DbContext, type Transaction } from '@bakulanku/db';
import { apiSchema, CONFIRMATION_RESEND_WAIT_SECONDS, distanceKm, estimateReadyAt, type OrderStatus, MAX_OPEN_ORDERS_PER_PHONE, NO_SHOW_LIMIT, NO_SHOW_WINDOW_DAYS, orderReceivedMessage, parseQuantity, priceLine, substituteAnsweredMessage, sumRupiah } from '@bakulanku/shared';
import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { OrderGate } from '../order-gate';
import { hashSessionToken as hashToken } from '../session';
import { todayIn, trimDecimal } from '../store-time';
import { proofsOf } from '../order-proofs';
import type { Handler, Services } from './auth';
import { fail } from './errors';
import { Refused } from './store-scope';
import { OtpRateLimitedError, type OtpService } from '../otp';
import { codeNotSentYet, codeRefused } from './otp-replies';

type OrderBody = z.infer<typeof apiSchema.createOrderBody>;

export interface BuyerOrderDeps {
  db: Database;
  gate: OrderGate;
  now: () => Date;
  notify?: Services['notify'];
  otp: OtpService;
  /** Where the web app lives: the order link in the confirmation message. */
  webUrl?: string;
}

/** Pickup times a little in the past are a slow connection, not a mistake. */
const PICKUP_GRACE_MS = 5 * 60_000;

// 'menunggu_bayar' too: the buyer who pays up front pays this QRIS (or the account) and sends proof.
const QRIS_VISIBLE: readonly string[] = ['menunggu_bayar', 'bayar_saat_ambil', 'disiapkan', 'siap_diambil'];

/** May goods still be added to this order? */
export const canAddTo = (order: { status: string; phoneConfirmedAt: Date | null; parentOrderId: string | null; source: string }, addOns: number) =>
  order.phoneConfirmedAt !== null && order.parentOrderId === null && order.source !== 'kasir' && addOns < 3
  && ['baru', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil', 'disiapkan'].includes(order.status);

async function viewOrder(tx: Transaction, orderId: string) {
  const [order] = await tx.select().from(s.orders).where(eq(s.orders.id, orderId));
  if (!order) return null;
  const [store] = await tx.select({ name: s.stores.name, slug: s.stores.slug }).from(s.stores).where(eq(s.stores.id, order.storeId));
  const linked = (await tx.execute<{ arah: string; id: string; kode: string; status: OrderStatus; total: string | number }>(
    sql`select arah, id, kode, status, total from tautan_pesanan(${orderId})`)).rows;
  const addOns = linked.filter((l) => l.arah === 'tambahan').map((l) => ({ id: l.id, code: l.kode, status: l.status, total: Number(l.total) }));
  const parent = linked.find((l) => l.arah === 'induk');
  // The merchant's own QRIS, as a way to pay at pickup, once the price is settled. The buyer already sees this order.
  const qris = QRIS_VISIBLE.includes(order.status)
    ? (await tx.execute<{ payload: string; nama_merchant: string }>(sql`select payload, nama_merchant from qris_toko_publik(${order.storeId})`)).rows[0] ?? null
    : null;
  const { rows: [account] = [] } = order.status === 'menunggu_bayar'
    ? await tx.execute<{ bank: string; nomor_rekening: string; nama_pemilik: string }>(sql`select bank, nomor_rekening, nama_pemilik from rekening_toko_untuk_pesanan(${orderId})`)
    : { rows: [] };
  const proofs = (await proofsOf(tx, [orderId]))(orderId);
  const items = await tx.select().from(s.orderItems).where(eq(s.orderItems.orderId, orderId))
    .orderBy(asc(s.orderItems.productName), asc(s.orderItems.id));
  const history = await tx.select().from(s.orderStatusHistory).where(eq(s.orderStatusHistory.orderId, orderId))
    .orderBy(asc(s.orderStatusHistory.id));
  const [review] = await tx.select({ rating: s.storeReviews.rating, comment: s.storeReviews.comment })
    .from(s.storeReviews).where(eq(s.storeReviews.orderId, orderId));
  const quantity = (value: string | null) => (value === null ? null : trimDecimal(value));
  return {
    id: order.id, number: String(order.number), code: order.code, status: order.status, storeName: store?.name ?? 'Toko',
    phoneConfirmed: order.phoneConfirmedAt !== null,
    storeSlug: store?.slug ?? '',
    parent: parent ? { id: parent.id, code: parent.kode } : null,
    addOns,
    canAddOn: canAddTo(order, addOns.length),
    buyerName: order.buyerName, source: order.source, paymentMethod: order.paymentMethod,
    pickupAt: order.pickupAt?.toISOString() ?? null, itemPieceCount: order.itemPieceCount ?? null, note: order.note,
    estimatedTotal: order.estimatedTotal, finalTotal: order.finalTotal,
    pickupCode: order.status === 'siap_diambil' ? order.pickupCode : null,
    qris: qris ? { payload: qris.payload, merchantName: qris.nama_merchant } : null,
    payTo: account ? { bankName: account.bank, accountNumber: account.nomor_rekening, accountHolder: account.nama_pemilik } : null,
    proofs,
    items: items.map((i) => ({
      id: i.id, productId: i.productId, unitId: i.unitId, productName: i.productName, unit: i.unit,
      requestedQuantity: trimDecimal(i.requestedQuantity), finalQuantity: quantity(i.finalQuantity),
      unitPrice: i.unitPrice, estimatedSubtotal: i.estimatedSubtotal, finalSubtotal: i.finalSubtotal,
      status: i.status, allowSubstitute: i.allowSubstitute, replacesItemId: i.replacesItemId, approval: i.approval,
    })),
    history: history.map((entry) => ({ status: entry.status, at: entry.at.toISOString() })),
    createdAt: order.createdAt.toISOString(),
    review: review ? { rating: review.rating, comment: review.comment } : null,
    delivery: {
      method: order.deliveryMethod, address: order.deliveryAddress,
      latitude: order.deliveryLatitude === null ? null : Number(order.deliveryLatitude),
      longitude: order.deliveryLongitude === null ? null : Number(order.deliveryLongitude),
      distanceKm: order.deliveryDistanceKm === null ? null : Number(order.deliveryDistanceKm),
      fee: order.deliveryFee,
    },
  };
}

/** The lines as the store sells them right now. Tobacco and hidden goods do not exist for a buyer. */
async function priceItems(tx: Transaction, storeId: string, today: string, items: OrderBody['items']) {
  const unitIds = items.map((i) => i.unitId);
  const rows = await tx.select({ unit: s.productUnits, product: s.products }).from(s.productUnits)
    .innerJoin(s.products, eq(s.products.id, s.productUnits.productId))
    .where(and(inArray(s.productUnits.id, unitIds), eq(s.products.storeId, storeId),
      eq(s.products.isActive, true), eq(s.products.tobacco, false), eq(s.products.isIngredient, false), eq(s.productUnits.isActive, true)));
  const productIds = items.map((i) => i.productId);
  const daily = await tx.selectDistinctOn([s.dailyPrices.productId], { productId: s.dailyPrices.productId, price: s.dailyPrices.price })
    .from(s.dailyPrices).where(and(inArray(s.dailyPrices.productId, productIds), lte(s.dailyPrices.date, today)))
    .orderBy(s.dailyPrices.productId, desc(s.dailyPrices.date));
  const availability = await tx.execute<{ produk_satuan_id: string; tersedia: boolean }>(
    sql`select produk_satuan_id, tersedia from ketersediaan_produk(${storeId})`);
  const available = new Set(availability.rows.filter((r) => r.tersedia).map((r) => r.produk_satuan_id));

  return items.map((item) => {
    const row = rows.find((r) => r.unit.id === item.unitId && r.product.id === item.productId);
    const usesDaily = row && row.unit.isBase && row.product.kind !== 'kemasan';
    const price = !row ? null : usesDaily ? daily.find((d) => d.productId === row.product.id)?.price ?? null : row.unit.price;
    if (!row || price === null) {
      throw new Refused(400, 'barang_tidak_tersedia', 'Ada barang yang sudah tidak dijual. Muat ulang halaman toko, lalu pesan lagi.');
    }
    const { product, unit } = row;
    if (!available.has(unit.id)) {
      throw new Refused(409, 'barang_habis', `${product.name} (${unit.name}) sedang habis.`);
    }
    const weighed = unit.isBase && product.kind === 'timbang';
    if (!weighed && parseQuantity(item.quantity) % 1000n !== 0n) {
      throw new Refused(400, 'jumlah_pecahan', `${product.name} dibeli per ${unit.name}, jadi jumlahnya harus bulat.`);
    }
    const wholesale = unit.wholesalePrice !== null && unit.wholesaleMinQuantity !== null
      ? { price: unit.wholesalePrice, minQuantity: trimDecimal(unit.wholesaleMinQuantity) } : undefined;
    const line = priceLine(item.quantity, { price, wholesale }, { weighed });
    return {
      storeId, productId: product.id, unitId: unit.id, productName: product.name, unit: unit.name,
      requestedQuantity: item.quantity, unitPrice: line.unitPrice, estimatedSubtotal: line.total,
      allowSubstitute: item.allowSubstitute, serviceDurationHours: product.serviceDurationHours ?? null,
    };
  });
}

/** A retry must be the same order; the link alone must not be enough to hide a different one. */
function sameRequest(existing: NonNullable<Awaited<ReturnType<typeof viewOrder>>>, phone: string, storedPhone: string, body: OrderBody) {
  const key = (productId: string | null, unitId: string | null, quantity: string) =>
    `${productId}:${unitId}:${parseQuantity(quantity)}`;
  const before = existing.items.map((i) => key(i.productId, i.unitId, i.requestedQuantity)).sort();
  const after = body.items.map((i) => key(i.productId, i.unitId, i.quantity)).sort();
  return phone === storedPhone && existing.buyerName === body.buyerName && before.join() === after.join();
}

export function buyerOrderHandlers({ db, gate, otp, now, notify, webUrl }: BuyerOrderDeps): Record<string, Handler> {
  /** Who may see this order: whoever holds the link, or the signed-in buyer it belongs to. */
  const buyer = (request: FastifyRequest): DbContext => {
    const token = request.headers['x-order-token'];
    return {
      orderTokenHash: typeof token === 'string' ? hashToken(token) : undefined,
      userId: request.session?.user.id,
    };
  };
  const notFound = 'Pesanan tidak ditemukan. Buka lagi link pesanan dari WhatsApp.';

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

    /**
     * "Lacak pesanan": the code and the number that ordered give back the order's link. The same answer whether the code is
     * wrong, the number is wrong or there is no such order, and a wrong try is counted against the number.
     */
    'POST /v1/orders/lookup': async (request, reply) => {
      const { code, phone } = request.body as z.infer<typeof apiSchema.orderLookupBody>;
      if (!(await gate.tryLookup(phone))) {
        return fail(reply, 429, 'terlalu_sering', 'Terlalu banyak percobaan. Coba lagi satu jam lagi, atau buka link pesanan dari WhatsApp.');
      }
      const found = await withContext(db, {}, async (tx) => (await tx.execute<{ id: string; toko_id: string; idempotency_key: string | null; token_lacak_hash: string }>(
        sql`select * from cari_pesanan_kode(${code}, ${phone})`)).rows[0]);
      // The link is made again from the order's key; a link that does not match what is stored is not given out.
      const token = found?.idempotency_key ? gate.tokenFor(found.toko_id, found.idempotency_key) : null;
      if (!found || !token || hashToken(token) !== found.token_lacak_hash) {
        return fail(reply, 404, 'pesanan_tidak_ditemukan', 'Pesanan tidak ditemukan. Periksa kode dan nomor WhatsApp yang dipakai saat memesan.');
      }
      await gate.lookupWasRight(phone);
      return { orderId: found.id, trackingToken: token };
    },

    // "Cari pesanan saya": the buyer proves the number with a WhatsApp code and gets the running orders of that number. No session is made.
    // A number with no running order goes through the same limits and answers the same, but is sent nothing.
    'POST /v1/orders/find/request': async (request, reply) => {
      const { phone } = request.body as z.infer<typeof apiSchema.findOrdersBody>;
      const rows = await withContext(db, {}, async (tx) => (await tx.execute(sql`select 1 from cari_pesanan_nomor(${phone}) limit 1`)).rows);
      try {
        return await otp.request('cari_pesanan', phone, { send: rows.length > 0 });
      } catch (error) {
        if (error instanceof OtpRateLimitedError) return codeNotSentYet(reply, error);
        // A queue that is down must not tell a number with orders from one without: the same answer, and the failure only in the log.
        request.log.warn('find-orders code was not queued');
        return otp.answerShape();
      }
    },

    'POST /v1/orders/find/verify': async (request, reply) => {
      const { phone, code } = request.body as z.infer<typeof apiSchema.findOrdersVerifyBody>;
      const check = await otp.verify('cari_pesanan', phone, code);
      if (!check.ok) return codeRefused(reply, check);
      const rows = await withContext(db, {}, async (tx) => (await tx.execute<{
        id: string; toko_id: string; idempotency_key: string | null; token_lacak_hash: string; kode: string; nama_toko: string;
        status: OrderStatus; total: string | number; dibuat_pada: Date | string;
      }>(sql`select * from cari_pesanan_nomor(${phone})`)).rows);
      // Each link is made again from the order's key; one that does not match what is stored is not given out.
      const orders = rows.flatMap((row) => {
        const token = row.idempotency_key ? gate.tokenFor(row.toko_id, row.idempotency_key) : null;
        if (!token || hashToken(token) !== row.token_lacak_hash) return [];
        return [{ orderId: row.id, trackingToken: token, code: row.kode, storeName: row.nama_toko, status: row.status,
          total: Number(row.total), createdAt: new Date(row.dibuat_pada).toISOString() }];
      });
      return { orders };
    },

    'GET /v1/orders/:orderId': async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const order = await withContext(db, buyer(request), (tx) => viewOrder(tx, orderId));
      return order ?? fail(reply, 404, 'pesanan_tidak_ditemukan', notFound);
    },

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

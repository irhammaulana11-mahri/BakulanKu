/**
 * C13 + T20: the merchant's side of an order. Every status change goes through the shared state
 * machine, with the order row locked. WhatsApp messages are queued after the change is committed.
 */
import { randomInt } from 'node:crypto';
import { schema as s, type Transaction } from '@bakulanku/db';
import {
  acceptedStatus, canTransition, directAcceptBlockers, formatStock, hasPermission, nextReadyAt, orderCancelledMessage, orderReceivedMessage, parseQuantity,
  parseStock, paymentAcceptedMessage, paymentRefusedMessage, priceLine, readyForDeliveryMessage, readyForPickupMessage, STOCK_RESERVING_STATUSES,
  sumRupiah, toBaseQuantity, totalConfirmedMessage,
  PICKUP_CODE_LENGTH, type apiSchema, type OrderStatus, type TransitionFacts,
} from '@bakulanku/shared';
import { and, asc, desc, eq, gte, inArray, lte, ne, or, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { StoreAccess } from '../guard';
import type { OrderGate } from '../order-gate';
import { proofsOf } from '../order-proofs';
import { hashSessionToken as hashToken } from '../session';
import { trimDecimal } from '../store-time';
import type { Handler, Services } from './auth';
import { fail } from './errors';
import { context, inStore, M, Refused, type RefusalAudit, type StoreDeps } from './store-scope';

export interface MerchantOrderDeps extends StoreDeps {
  notify?: Services['notify'];
  webUrl?: string;
  /** Rebuilds the buyer's link for messages. */
  gate?: OrderGate;
}

type Order = typeof s.orders.$inferSelect;
type Item = typeof s.orderItems.$inferSelect;
type ConfirmBody = z.infer<typeof apiSchema.confirmPriceBody>;

const NOTHING_LEFT = 'Semua barang habis atau pengganti ditolak';
const unconfirmed = () => new Refused(409, 'nomor_belum_dikonfirmasi', 'Pembeli belum menekan "Ya, ini pesanan saya" di WhatsApp-nya. Tunggu, atau hubungi pembeli lewat WhatsApp.');
const wrongStatus = () => new Refused(409, 'status_tidak_cocok', 'Pesanan ini sudah berubah. Muat ulang daftar pesanan.');

async function lockOrder(tx: Transaction, storeId: string, orderId: string): Promise<Order> {
  const [order] = await tx.select().from(s.orders)
    .where(and(eq(s.orders.id, orderId), eq(s.orders.storeId, storeId))).for('update');
  if (!order) throw new Refused(404, 'pesanan_tidak_ditemukan', 'Pesanan tidak ditemukan.');
  return order;
}

const itemsOf = (tx: Transaction, orderIds: string[]) => tx.select().from(s.orderItems)
  .where(inArray(s.orderItems.orderId, orderIds)).orderBy(asc(s.orderItems.productName), asc(s.orderItems.id));

/** Stock of the given products, with what other accepted orders already hold, in base units. */
async function stockLevels(tx: Transaction, productIds: string[]) {
  if (productIds.length === 0) return {};
  const balances = await tx.select({
    productId: s.products.id, inStock: s.products.inStock, onHand: s.productStock.onHand,
  }).from(s.productStock).innerJoin(s.products, eq(s.products.id, s.productStock.productId))
    .where(inArray(s.products.id, productIds));
  const held = await tx.select({
    productId: s.orderItems.productId, unitContent: s.orderItems.unitContent,
    quantity: sql<string>`coalesce(${s.orderItems.finalQuantity}, ${s.orderItems.requestedQuantity})`,
  }).from(s.orderItems).innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId)).where(and(
    inArray(s.orderItems.productId, productIds), eq(s.orderItems.status, 'tersedia'),
    inArray(s.orders.status, [...STOCK_RESERVING_STATUSES])));

  return Object.fromEntries(balances.map((b) => {
    const reserved = held.filter((l) => l.productId === b.productId && parseStock(l.quantity) > 0n)
      .reduce((sum, l) => sum + parseStock(toBaseQuantity(l.quantity, l.unitContent)), 0n);
    return [b.productId, { onHand: b.onHand, reserved: formatStock(reserved), inStock: b.inStock }];
  }));
}

async function productsById(tx: Transaction, ids: string[]) {
  const rows = ids.length ? await tx.select().from(s.products).where(inArray(s.products.id, ids)) : [];
  return new Map(rows.map((p) => [p.id, p]));
}

export async function views(tx: Transaction, store: StoreAccess, orders: Order[]) {
  if (orders.length === 0) return [];
  const ids = orders.map((o) => o.id);
  const [storeRow] = await tx.select({ name: s.stores.name }).from(s.stores).where(eq(s.stores.id, store.storeId));
  const items = await itemsOf(tx, ids);
  const history = await tx.select().from(s.orderStatusHistory).where(inArray(s.orderStatusHistory.orderId, ids))
    .orderBy(asc(s.orderStatusHistory.id));
  const productIds = [...new Set(items.flatMap((i) => i.productId ?? []))];
  const products = await productsById(tx, productIds);
  const levels = await stockLevels(tx, productIds);
  const proofsFor = await proofsOf(tx, ids);
  const reviews = await tx.select({ orderId: s.storeReviews.orderId, rating: s.storeReviews.rating, comment: s.storeReviews.comment })
    .from(s.storeReviews).where(inArray(s.storeReviews.orderId, ids));
  const [storeSlug] = await tx.select({ slug: s.stores.slug }).from(s.stores).where(eq(s.stores.id, store.storeId));
  const related = await tx.select({ id: s.orders.id, code: s.orders.code, status: s.orders.status, parent: s.orders.parentOrderId, total: s.orders.finalTotal, estimated: s.orders.estimatedTotal })
    .from(s.orders).where(or(inArray(s.orders.parentOrderId, ids), inArray(s.orders.id, orders.flatMap((o) => o.parentOrderId ?? []))));
  const showStock = hasPermission(store, 'stok.lihat');
  const quantity = (value: string | null) => (value === null ? null : trimDecimal(value));

  return orders.map((order) => {
    const own = items.filter((i) => i.orderId === order.id);
    const blockers = order.status === 'baru' ? directAcceptBlockers(own.map((i) => ({
      productId: i.productId ?? i.id, kind: products.get(i.productId ?? '')?.kind ?? 'timbang',
      quantity: trimDecimal(i.requestedQuantity), unitContent: i.unitContent,
    })), levels) : [];
    return {
      id: order.id, number: String(order.number), code: order.code, status: order.status, storeName: storeRow!.name,
      phoneConfirmed: order.phoneConfirmedAt !== null,
      messageStatus: order.waMessageStatus ?? null,
      storeSlug: storeSlug?.slug ?? '',
      parent: (() => { const p = related.find((r) => r.id === order.parentOrderId); return p ? { id: p.id, code: p.code } : null; })(),
      addOns: related.filter((r) => r.parent === order.id).map((r) => ({ id: r.id, code: r.code, status: r.status, total: r.total ?? r.estimated })),
      canAddOn: false,
      buyerName: order.buyerName, buyerPhone: order.buyerPhone, source: order.source, paymentMethod: order.paymentMethod,
      pickupAt: order.pickupAt?.toISOString() ?? null, itemPieceCount: order.itemPieceCount ?? null, note: order.note,
      estimatedTotal: order.estimatedTotal, finalTotal: order.finalTotal,
      // The buyer proves the pickup with this code, so the merchant's screens never show it.
      pickupCode: null,
      proofs: proofsFor(order.id),
      canAcceptDirectly: order.status === 'baru' && own.length > 0 && blockers.length === 0,
      items: own.map((i) => {
        const product = products.get(i.productId ?? '');
        const level = i.productId ? levels[i.productId] : undefined;
        return {
          id: i.id, productId: i.productId, unitId: i.unitId, productName: i.productName, unit: i.unit,
          requestedQuantity: trimDecimal(i.requestedQuantity), finalQuantity: quantity(i.finalQuantity),
          unitPrice: i.unitPrice, estimatedSubtotal: i.estimatedSubtotal, finalSubtotal: i.finalSubtotal,
          status: i.status, allowSubstitute: i.allowSubstitute, replacesItemId: i.replacesItemId, approval: i.approval,
          unitContent: trimDecimal(i.unitContent),
          acceptBlocker: blockers.find((b) => b.productId === (i.productId ?? i.id))?.reason ?? null,
          availableStock: showStock && product?.tracksStock && level
            ? formatStock(parseStock(level.onHand) - parseStock(level.reserved)) : null,
        };
      }),
      history: history.filter((x) => x.orderId === order.id).map((x) => ({ status: x.status, at: x.at.toISOString() })),
      createdAt: order.createdAt.toISOString(),
      review: (() => { const r = reviews.find((v) => v.orderId === order.id); return r ? { rating: r.rating, comment: r.comment } : null; })(),
      delivery: {
        method: order.deliveryMethod, address: order.deliveryAddress,
        latitude: order.deliveryLatitude === null ? null : Number(order.deliveryLatitude),
        longitude: order.deliveryLongitude === null ? null : Number(order.deliveryLongitude),
        distanceKm: order.deliveryDistanceKm === null ? null : Number(order.deliveryDistanceKm),
        fee: order.deliveryFee,
      },
    };
  });
}

export async function view(tx: Transaction, store: StoreAccess, orderId: string) {
  const [order] = await tx.select().from(s.orders).where(and(eq(s.orders.id, orderId), eq(s.orders.storeId, store.storeId)));
  if (!order) throw new Refused(404, 'pesanan_tidak_ditemukan', 'Pesanan tidak ditemukan.');
  return (await views(tx, store, [order]))[0]!;
}

async function move(tx: Transaction, order: Order, to: OrderStatus, actor: 'pedagang' | 'sistem',
  extra: Partial<typeof s.orders.$inferInsert> = {}, facts: TransitionFacts = {}) {
  if (!canTransition(order.status, to, actor, facts)) throw wrongStatus();
  await tx.update(s.orders).set({ ...extra, status: to, updatedAt: new Date() }).where(eq(s.orders.id, order.id));
  order.status = to;
}

/** After the lines are priced or an offer is withdrawn: wait for the buyer, move on, or give up. */
async function settle(tx: Transaction, order: Order) {
  const items = await itemsOf(tx, [order.id]);
  const finalTotal = sumRupiah([...items.map((i) => i.finalSubtotal ?? 0), order.deliveryFee]);
  if (order.status === 'baru') await move(tx, order, 'konfirmasi_harga', 'pedagang', { finalTotal });
  else await tx.update(s.orders).set({ finalTotal, updatedAt: new Date() }).where(eq(s.orders.id, order.id));
  if (items.some((i) => i.approval === 'menunggu')) return;
  if (!items.some((i) => i.status === 'tersedia' && Number(i.finalQuantity) > 0)) {
    await move(tx, order, 'dibatalkan', 'sistem', { cancelledBy: 'sistem', cancelReason: NOTHING_LEFT }, { nothingLeftToSell: true });
  } else {
    await move(tx, order, acceptedStatus(order.paymentMethod), 'sistem', {}, { allSubstitutionsAnswered: true });
  }
}

/** Today's price of a sale unit: the daily price for the base unit of weighed and counted goods. */
async function priceList(tx: Transaction, storeId: string, today: string, unitIds: string[]) {
  const rows = unitIds.length ? await tx.select({ unit: s.productUnits, product: s.products }).from(s.productUnits)
    .innerJoin(s.products, eq(s.products.id, s.productUnits.productId))
    .where(and(inArray(s.productUnits.id, unitIds), eq(s.products.storeId, storeId))) : [];
  const daily = rows.length ? await tx.selectDistinctOn([s.dailyPrices.productId], {
    productId: s.dailyPrices.productId, price: s.dailyPrices.price,
  }).from(s.dailyPrices)
    .where(and(inArray(s.dailyPrices.productId, rows.map((r) => r.product.id)), lte(s.dailyPrices.date, today)))
    .orderBy(s.dailyPrices.productId, desc(s.dailyPrices.date)) : [];

  return new Map(rows.map(({ unit, product }) => {
    const usesDaily = unit.isBase && product.kind !== 'kemasan';
    return [unit.id, {
      unit, product,
      price: usesDaily ? daily.find((d) => d.productId === product.id)?.price ?? null : unit.price,
      weighed: unit.isBase && product.kind === 'timbang',
      wholesale: unit.wholesalePrice !== null && unit.wholesaleMinQuantity !== null
        ? { price: unit.wholesalePrice, minQuantity: trimDecimal(unit.wholesaleMinQuantity) } : undefined,
    }];
  }));
}

function assertWholeUnless(weighed: boolean, quantity: string, name: string, unit: string) {
  if (!weighed && parseQuantity(quantity) % 1000n !== 0n) {
    throw new Refused(400, 'jumlah_pecahan', `${name} dihitung per ${unit}, jadi jumlahnya harus bulat.`);
  }
}

async function confirmPrice(tx: Transaction, storeId: string, today: string, order: Order, body: ConfirmBody, nowTime: Date) {
  if (order.status !== 'baru') throw wrongStatus();
  const asked = (await itemsOf(tx, [order.id])).filter((i) => i.replacesItemId === null);
  const answers = new Map(body.items.map((a) => [a.itemId, a]));
  if (answers.size !== asked.length || asked.some((i) => !answers.has(i.id))) {
    throw new Refused(400, 'barang_belum_lengkap', 'Setiap barang pesanan harus diisi: tersedia, habis, atau diganti.');
  }
  const unitIds = [...asked.flatMap((i) => i.unitId ?? []), ...body.items.flatMap((a) => (a.status === 'diganti' ? [a.unitId] : []))];
  const prices = await priceList(tx, storeId, today, unitIds);
  const set = (item: Item, values: Partial<typeof s.orderItems.$inferInsert>) =>
    tx.update(s.orderItems).set(values).where(eq(s.orderItems.id, item.id));
  const durations: (number | null | undefined)[] = [];

  for (const item of asked) {
    const answer = answers.get(item.id)!;
    if (answer.status === 'tersedia') {
      const now = prices.get(item.unitId ?? '');
      durations.push(now?.product.serviceDurationHours);
      const weighed = now?.weighed ?? false;
      assertWholeUnless(weighed, answer.finalQuantity, item.productName, item.unit);
      // A unit that lost its price keeps the one the buyer ordered at.
      const line = priceLine(answer.finalQuantity,
        { price: now?.price ?? item.unitPrice, wholesale: now?.price != null ? now.wholesale : undefined }, { weighed });
      await set(item, { finalQuantity: answer.finalQuantity, unitPrice: line.unitPrice, finalSubtotal: line.total });
      continue;
    }
    if (answer.status === 'diganti') {
      if (!item.allowSubstitute) {
        throw new Refused(400, 'tidak_boleh_diganti', `Pembeli tidak mau ${item.productName} diganti. Tandai habis saja.`);
      }
      const other = prices.get(answer.unitId);
      if (!other || other.product.id !== answer.productId || other.price === null || !other.unit.isActive
        || !other.product.isActive || other.product.tobacco) {
        throw new Refused(400, 'barang_tidak_tersedia', 'Barang pengganti itu tidak bisa ditawarkan.');
      }
      durations.push(other.product.serviceDurationHours);
      assertWholeUnless(other.weighed, answer.finalQuantity, other.product.name, other.unit.name);
      const line = priceLine(answer.finalQuantity, { price: other.price, wholesale: other.wholesale }, { weighed: other.weighed });
      await tx.insert(s.orderItems).values({
        orderId: order.id, storeId, productId: other.product.id, unitId: other.unit.id, productName: other.product.name,
        unit: other.unit.name, requestedQuantity: answer.finalQuantity, finalQuantity: answer.finalQuantity,
        unitPrice: line.unitPrice, estimatedSubtotal: line.total, finalSubtotal: line.total,
        replacesItemId: item.id, approval: 'menunggu',
      });
    }
    await set(item, { status: answer.status, finalQuantity: '0', finalSubtotal: 0 });
  }
  // Only lines the merchant has, or offers instead, count; a time the buyer asked for stays, one the app worked out follows the answer.
  const ready = nextReadyAt({ at: order.pickupAt, auto: order.pickupAtAuto }, nowTime, durations);
  const readyChanged = ready.at?.getTime() !== order.pickupAt?.getTime() || ready.auto !== order.pickupAtAuto;
  if (body.itemPieceCount !== undefined || readyChanged) {
    await tx.update(s.orders).set({
      ...(body.itemPieceCount !== undefined ? { itemPieceCount: body.itemPieceCount } : {}),
      ...(readyChanged ? { pickupAt: ready.at, pickupAtAuto: ready.auto } : {}),
    }).where(eq(s.orders.id, order.id));
  }
  await settle(tx, order);
}

/** How long a finished pickup is answered again instead of counted as a wrong code. */
export const PICKUP_REPEAT_MS = 10 * 60_000;

async function newPickupCode(tx: Transaction, storeId: string, now: Date) {
  // One code at a time per store, so two orders cannot be given the same one.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kode:${storeId}`}, 0))`);
  const waiting = await tx.select({ code: s.orders.pickupCode }).from(s.orders)
    .where(and(eq(s.orders.storeId, storeId), or(eq(s.orders.status, 'siap_diambil'),
      // Not reused while a repeat of the last pickup may still arrive.
      and(eq(s.orders.status, 'selesai'), gte(s.orders.completedAt, new Date(now.getTime() - PICKUP_REPEAT_MS))))));
  const used = new Set(waiting.map((w) => w.code));
  for (;;) {
    const code = String(randomInt(10 ** PICKUP_CODE_LENGTH)).padStart(PICKUP_CODE_LENGTH, '0');
    if (!used.has(code)) return code;
  }
}

export function merchantOrderHandlers(deps: MerchantOrderDeps): Record<string, Handler> {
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

    [`POST ${M}/orders/:orderId/payment/accept`]: (request, reply) =>
      judgePayment(request, reply, { accept: true, channel: (request.body as z.infer<typeof apiSchema.paymentAcceptBody>).channel }),

    [`POST ${M}/orders/:orderId/payment/refuse`]: (request, reply) =>
      judgePayment(request, reply, { accept: false, reason: (request.body as z.infer<typeof apiSchema.paymentRefuseBody>).reason }),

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

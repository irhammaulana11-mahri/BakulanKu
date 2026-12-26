/** The order as the merchant's screens read it: items, stock left, proofs and the buyer's link state. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { directAcceptBlockers, formatStock, hasPermission, parseStock, STOCK_RESERVING_STATUSES, toBaseQuantity } from '@bakulanku/shared';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import type { StoreAccess } from '../guard';
import { proofsOf } from '../order-proofs';
import { trimDecimal } from '../store-time';
import { Refused } from './store-scope';
import { type Order, itemsOf } from './merchant-order-support';

/** Stock of the given products, with what other accepted orders already hold, in base units. */
export async function stockLevels(tx: Transaction, productIds: string[]) {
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

export async function productsById(tx: Transaction, ids: string[]) {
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

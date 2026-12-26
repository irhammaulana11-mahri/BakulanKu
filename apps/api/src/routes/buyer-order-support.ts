import { schema as s, type Database, type DbContext, type Transaction } from '@bakulanku/db';
import { apiSchema, type OrderStatus, parseQuantity, priceLine } from '@bakulanku/shared';
import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { OrderGate } from '../order-gate';
import { hashSessionToken as hashToken } from '../session';
import { trimDecimal } from '../store-time';
import { proofsOf } from '../order-proofs';
import type { Services } from './auth';
import { Refused } from './store-scope';
import { type OtpService } from '../otp';

export type OrderBody = z.infer<typeof apiSchema.createOrderBody>;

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
export const PICKUP_GRACE_MS = 5 * 60_000;

// 'menunggu_bayar' too: the buyer who pays up front pays this QRIS (or the account) and sends proof.
export const QRIS_VISIBLE: readonly string[] = ['menunggu_bayar', 'bayar_saat_ambil', 'disiapkan', 'siap_diambil'];

/** May goods still be added to this order? */
export const canAddTo = (order: { status: string; phoneConfirmedAt: Date | null; parentOrderId: string | null; source: string }, addOns: number) =>
  order.phoneConfirmedAt !== null && order.parentOrderId === null && order.source !== 'kasir' && addOns < 3
  && ['baru', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil', 'disiapkan'].includes(order.status);

export async function viewOrder(tx: Transaction, orderId: string) {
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
export async function priceItems(tx: Transaction, storeId: string, today: string, items: OrderBody['items']) {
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
export function sameRequest(existing: NonNullable<Awaited<ReturnType<typeof viewOrder>>>, phone: string, storedPhone: string, body: OrderBody) {
  const key = (productId: string | null, unitId: string | null, quantity: string) =>
    `${productId}:${unitId}:${parseQuantity(quantity)}`;
  const before = existing.items.map((i) => key(i.productId, i.unitId, i.requestedQuantity)).sort();
  const after = body.items.map((i) => key(i.productId, i.unitId, i.quantity)).sort();
  return phone === storedPhone && existing.buyerName === body.buyerName && before.join() === after.join();
}

/** Who may see this order: whoever holds the link, or the signed-in buyer it belongs to. */
export const buyerContext = (request: FastifyRequest): DbContext => {
  const token = request.headers['x-order-token'];
  return {
    orderTokenHash: typeof token === 'string' ? hashToken(token) : undefined,
    userId: request.session?.user.id,
  };
};

export const ORDER_NOT_FOUND = 'Pesanan tidak ditemukan. Buka lagi link pesanan dari WhatsApp.';

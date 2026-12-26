/** Moving an order between statuses, settling its items and confirming the final price. */
import { randomInt } from 'node:crypto';
import { schema as s, type Transaction } from '@bakulanku/db';
import { acceptedStatus, canTransition, nextReadyAt, parseQuantity, priceLine, sumRupiah, PICKUP_CODE_LENGTH, type OrderStatus, type TransitionFacts } from '@bakulanku/shared';
import { and, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { trimDecimal } from '../store-time';
import { Refused } from './store-scope';
import { type Order, type Item, type ConfirmBody, NOTHING_LEFT, wrongStatus, itemsOf } from './merchant-order-support';

export async function move(tx: Transaction, order: Order, to: OrderStatus, actor: 'pedagang' | 'sistem',
  extra: Partial<typeof s.orders.$inferInsert> = {}, facts: TransitionFacts = {}) {
  if (!canTransition(order.status, to, actor, facts)) throw wrongStatus();
  await tx.update(s.orders).set({ ...extra, status: to, updatedAt: new Date() }).where(eq(s.orders.id, order.id));
  order.status = to;
}

/** After the lines are priced or an offer is withdrawn: wait for the buyer, move on, or give up. */
export async function settle(tx: Transaction, order: Order) {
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
export async function priceList(tx: Transaction, storeId: string, today: string, unitIds: string[]) {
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

export function assertWholeUnless(weighed: boolean, quantity: string, name: string, unit: string) {
  if (!weighed && parseQuantity(quantity) % 1000n !== 0n) {
    throw new Refused(400, 'jumlah_pecahan', `${name} dihitung per ${unit}, jadi jumlahnya harus bulat.`);
  }
}

export async function confirmPrice(tx: Transaction, storeId: string, today: string, order: Order, body: ConfirmBody, nowTime: Date) {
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

export async function newPickupCode(tx: Transaction, storeId: string, now: Date) {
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

/**
 * C15 + T22: handing the goods over. The buyer's code finishes the order, and payment, cash book,
 * stock, cost of goods and status are written in one database transaction.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { canTransition, costOfStock, formatStock, orderCompletedMessage, parseStock, recipeCost, recipeQuantity, toBaseQuantity, type apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler, Services } from './auth';
import type { OrderGate } from '../order-gate';
import { trimDecimal } from '../store-time';
import { PICKUP_REPEAT_MS, view } from './merchant-orders';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

export interface PickupDeps extends StoreDeps {
  gate: OrderGate;
  notify?: Services['notify'];
}

type PickupBody = z.infer<typeof apiSchema.pickupBody>;
type Order = typeof s.orders.$inferSelect;

/**
 * Takes the sold goods out of stock and records what each line cost, by weighted average. With `itemIds`, only those lines are taken.
 * A menu with a recipe takes its ingredients instead of itself: one outgoing movement per ingredient, and the line's cost is what they
 * cost together, or unknown (null) when any of them has no stock or no value to average. Stock may go below zero: nothing here refuses a sale.
 */
export async function takeFromStock(tx: Transaction, order: Order, userId: string, itemIds?: string[]) {
  const lines = await tx.select({ item: s.orderItems, tracksStock: s.products.tracksStock }).from(s.orderItems)
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    .where(and(eq(s.orderItems.orderId, order.id), eq(s.orderItems.status, 'tersedia'),
      ...(itemIds ? [inArray(s.orderItems.id, itemIds)] : [])));
  const taken = lines.filter((l) => Number(l.item.finalQuantity) > 0);
  const recipes = taken.length === 0 ? [] : await tx.select().from(s.recipeItems)
    .where(inArray(s.recipeItems.productId, taken.map((l) => l.item.productId!)));
  const sold = taken.filter((l) => l.tracksStock || recipes.some((r) => r.productId === l.item.productId));
  if (sold.length === 0) return;
  // Everyone who changes stock for an order locks these rows in product order.
  const toLock = new Set<string>();
  for (const { item } of sold) {
    const parts = recipes.filter((r) => r.productId === item.productId);
    if (parts.length === 0) toLock.add(item.productId!);
    for (const part of parts) toLock.add(part.ingredientId);
  }
  await tx.select({ id: s.productStock.productId }).from(s.productStock)
    .where(inArray(s.productStock.productId, [...toLock]))
    .orderBy(asc(s.productStock.productId)).for('update');

  for (const { item } of sold) {
    const productId = item.productId!;
    const quantity = toBaseQuantity(trimDecimal(item.finalQuantity!), trimDecimal(item.unitContent));
    const parts = recipes.filter((r) => r.productId === productId);
    if (parts.length === 0) {
      const [balance] = await tx.select().from(s.productStock).where(eq(s.productStock.productId, productId));
      // Unknown (null), not zero, when the books hold no stock or no value to average.
      const known = balance!.value > 0 && parseStock(balance!.onHand) > 0n;
      const cost = known ? costOfStock(balance!.value, balance!.onHand, quantity) : null;
      await tx.insert(s.stockMovements).values({
        storeId: order.storeId, productId, kind: 'keluar', quantity: formatStock(-parseStock(quantity)),
        value: -(cost ?? 0), orderItemId: item.id, recordedBy: userId,
      });
      await tx.insert(s.orderItemCosts).values({ orderItemId: item.id, storeId: order.storeId, cost });
      continue;
    }
    const costs: Array<{ quantity: string; onHand: string; value: number }> = [];
    for (const part of parts) {
      const used = recipeQuantity(quantity, trimDecimal(part.quantity));
      if (used === null) continue;
      const [balance] = await tx.select().from(s.productStock).where(eq(s.productStock.productId, part.ingredientId));
      const onHand = trimDecimal(balance!.onHand);
      costs.push({ quantity: used, onHand, value: balance!.value });
      const cost = balance!.value > 0 && parseStock(onHand) > 0n ? costOfStock(balance!.value, onHand, used) : 0;
      await tx.insert(s.stockMovements).values({
        storeId: order.storeId, productId: part.ingredientId, kind: 'keluar', quantity: formatStock(-parseStock(used)),
        value: -cost, orderItemId: item.id, recordedBy: userId,
      });
    }
    await tx.insert(s.orderItemCosts).values({ orderItemId: item.id, storeId: order.storeId, cost: recipeCost(costs) });
  }
}

export function pickupHandlers(deps: PickupDeps): Record<string, Handler> {
  return {
    [`POST ${M}/pickups`]: async (request, reply) => {
      // Set only by the call that finishes the order, so a repeated code sends nothing.
      let notice: { to: string; text: string; storeId: string; orderId: string } | undefined;
      const answer = await inStore(deps, request, reply, async (tx, today) => {
      const { code, paymentChannel } = request.body as PickupBody;
      const { store, userId } = context(request);
      if (!(await deps.gate.tryPickupCode(store.storeId))) {
        throw new Refused(429, 'kode_terkunci', 'Sudah 5 kali kode salah. Tunggu 15 menit, lalu cek lagi kode di HP pembeli.');
      }
      const now = deps.now();
      const [order] = await tx.select().from(s.orders).where(and(
        eq(s.orders.storeId, store.storeId), eq(s.orders.status, 'siap_diambil'), eq(s.orders.pickupCode, code))).for('update');

      if (!order) {
        // The answer to a pickup that went through may have been lost: give it again, book nothing.
        const [done] = await tx.select({ id: s.orders.id }).from(s.orders).where(and(
          eq(s.orders.storeId, store.storeId), eq(s.orders.status, 'selesai'), eq(s.orders.pickupCode, code),
          gte(s.orders.completedAt, new Date(now.getTime() - PICKUP_REPEAT_MS)),
        )).orderBy(desc(s.orders.completedAt)).limit(1);
        if (!done) throw new Refused(404, 'kode_salah', 'Kode ambil tidak cocok. Cek lagi kode di HP pembeli.');
        await deps.gate.pickupCodeWasRight(store.storeId);
        return view(tx, store, done.id);
      }
      await deps.gate.pickupCodeWasRight(store.storeId);
      if (!canTransition(order.status, 'selesai', 'pedagang')) {
        throw new Refused(409, 'status_tidak_cocok', 'Pesanan ini sudah berubah. Muat ulang daftar pesanan.');
      }

      const [paid] = await tx.select({ id: s.payments.id }).from(s.payments)
        .where(and(eq(s.payments.orderId, order.id), eq(s.payments.status, 'lunas')));
      const amount = order.finalTotal!;
      // Money already received (online QRIS) was booked when it arrived.
      if (!paid && amount > 0) {
        await tx.insert(s.payments).values({
          storeId: store.storeId, orderId: order.id, channel: paymentChannel, status: 'lunas', amount, paidAt: now,
        });
        await tx.insert(s.cashEntries).values({
          storeId: store.storeId, direction: 'masuk', amount, source: 'pesanan', channel: paymentChannel,
          orderId: order.id, description: `Pesanan #${order.number}`, date: today, recordedBy: userId,
        });
      }
      await takeFromStock(tx, order, userId);
      await tx.update(s.orders).set({ status: 'selesai', completedAt: now, updatedAt: now }).where(eq(s.orders.id, order.id));
      const result = await view(tx, store, order.id);
      notice = {
        to: order.buyerPhone, text: orderCompletedMessage({ storeName: result.storeName, orderNumber: order.code, total: amount }),
        storeId: store.storeId, orderId: order.id,
      };
      return result;
      });
      // After the transaction: a queue that is down must not undo a handover already booked.
      if (notice && !reply.sent && deps.notify) {
        await deps.notify(notice).catch(() => request.log.warn('completion notification was not queued'));
      }
      return answer;
    },
  };
}

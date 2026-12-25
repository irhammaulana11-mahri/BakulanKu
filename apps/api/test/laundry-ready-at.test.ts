/** The ready time of a laundry order follows its lines: worked out again when the app set it, left alone when the buyer asked for it. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
const HOUR = 3_600_000;
type Product = { id: string; units: { id: string }[] };
type Order = { id: string; createdAt: string; pickupAt: string | null; items: { id: string; productId: string | null }[] };
let express: Product; // 6 hours
let regular: Product; // 72 hours
const line = (product: Product, quantity = '1') => ({ productId: product.id, unitId: product.units[0]!.id, quantity });
const hoursBetween = (later: string | null, earlier: string) => (new Date(later!).getTime() - new Date(earlier).getTime()) / HOUR;

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-laundry-estimasi');
  await h.t.owner.db.update(h.s.stores).set({ goodsCategory: 'jasa_laundry' }).where(eq(h.s.stores.id, A.storeId));
  const create = async (name: string, price: number, serviceDurationHours: number) => {
    const res = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, { name, kind: 'timbang', unit: 'kg', price, serviceDurationHours });
    expect(res.statusCode, res.body).toBe(201);
    return res.json() as Product;
  };
  express = await create('Cuci Express', 12_000, 6);
  regular = await create('Cuci Reguler', 8_000, 72);
}, 60_000);
afterAll(() => h?.close());

const openBill = async (items: object[]) => {
  const res = await h.request('POST', `${M(A.storeId)}/pos-bills`, A.cookie, { buyerName: 'Ibu Rina', items }, { 'idempotency-key': crypto.randomUUID() });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as Order;
};
const placeOnline = async (body: object) => {
  const res = await h.request('POST', '/v1/stores/lapak-laundry-estimasi/orders', '', { buyerName: 'Pak Andi', buyerPhone: `0812${Math.floor(Math.random() * 1e8).toString().padStart(8, '0')}`, ...body }, { 'idempotency-key': crypto.randomUUID() });
  expect(res.statusCode, res.body).toBe(201);
  const order = res.json().order as Order;
  await h.confirmNumber(order.id);
  const detail = await h.request('GET', `${M(A.storeId)}/orders/${order.id}`, A.cookie);
  return { ...order, items: detail.json().items as Order['items'] };
};
const confirm = (order: { id: string }, items: object[]) => h.request('POST', `${M(A.storeId)}/orders/${order.id}/confirm-price`, A.cookie, { items });

describe('ready time of a laundry bill', () => {
  it('follows the longest service when one is added: 6 hours, then a 72 hour service', async () => {
    const bill = await openBill([line(express)]);
    expect(hoursBetween(bill.pickupAt, bill.createdAt)).toBe(6);
    const added = await h.request('POST', `${M(A.storeId)}/pos-bills/${bill.id}/items`, A.cookie, { items: [line(regular)] }, { 'idempotency-key': crypto.randomUUID() });
    expect(added.statusCode, added.body).toBe(200);
    expect(hoursBetween(added.json().pickupAt, bill.createdAt)).toBe(72);
  });

  it('shortens again when the longest service is taken off: 72 hours, then 6', async () => {
    const bill = await openBill([line(express), line(regular)]);
    expect(hoursBetween(bill.pickupAt, bill.createdAt)).toBe(72);
    const longest = bill.items.find((i) => i.productId === regular.id)!;
    const cancelled = await h.request('POST', `${M(A.storeId)}/pos-bills/${bill.id}/items/${longest.id}/cancel`, A.cookie, { reason: 'Pelanggan batal cuci reguler' });
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    expect(hoursBetween(cancelled.json().pickupAt, bill.createdAt)).toBe(6);
  });
});

describe('ready time of a laundry order placed online', () => {
  it('is worked out again from the answer: a 6 hour service replaced by a 72 hour one, counted from the confirmation', async () => {
    const order = await placeOnline({ items: [{ ...line(express), allowSubstitute: true }] });
    expect(hoursBetween(order.pickupAt, order.createdAt)).toBe(6);
    const res = await confirm(order, [{ itemId: order.items[0]!.id, status: 'diganti', productId: regular.id, unitId: regular.units[0]!.id, finalQuantity: '2' }]);
    expect(res.statusCode, res.body).toBe(200);
    const hours = hoursBetween(res.json().pickupAt, order.createdAt);
    expect(hours).toBeGreaterThanOrEqual(72);
    expect(hours).toBeLessThan(72 + 1 / 6); // counted from the confirmation, a few seconds later, not from the order
  });

  it('does not count a service the merchant says is not available', async () => {
    const order = await placeOnline({ items: [line(express), line(regular)] });
    expect(hoursBetween(order.pickupAt, order.createdAt)).toBe(72);
    const [first, second] = order.items.sort((a, b) => (a.productId === express.id ? -1 : b.productId === express.id ? 1 : 0)) as [Order['items'][0], Order['items'][0]];
    const res = await confirm(order, [
      { itemId: first.id, status: 'tersedia', finalQuantity: '1' },
      { itemId: second.id, status: 'habis' },
    ]);
    expect(res.statusCode, res.body).toBe(200);
    const hours = hoursBetween(res.json().pickupAt, order.createdAt);
    expect(hours).toBeGreaterThanOrEqual(6);
    expect(hours).toBeLessThan(6 + 1 / 6);
  });

  it('keeps a time the buyer asked for, whatever the answer is', async () => {
    const asked = new Date(Date.now() + 2 * HOUR).toISOString();
    const order = await placeOnline({ pickupAt: asked, items: [{ ...line(express), allowSubstitute: true }] });
    expect(order.pickupAt).toBe(asked);
    const res = await confirm(order, [{ itemId: order.items[0]!.id, status: 'diganti', productId: regular.id, unitId: regular.units[0]!.id, finalQuantity: '1' }]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().pickupAt).toBe(asked);
  });
});

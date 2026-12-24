/** A sold menu takes its ingredients out of stock and records what they cost; every way back returns all of them. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
const M = `/v1/merchant/stores`;
type Product = { id: string; units: { id: string }[] };
let rice: Product, egg: Product, sugar: Product, menu: Product;

const create = async (payload: object) => {
  const response = await h.request('POST', `${M}/${A.storeId}/products`, A.cookie, payload);
  expect(response.statusCode, response.body).toBe(201);
  return response.json() as Product;
};
const stocked = (p: Product, quantity: string, value: number) =>
  h.t.owner.db.insert(h.s.stockMovements).values({ storeId: A.storeId, productId: p.id, kind: 'masuk', quantity, value });
const setRecipe = async (target: Product, items: Array<{ ingredientId: string; quantity: string }>) =>
  expect((await h.request('PUT', `${M}/${A.storeId}/products/${target.id}/recipe`, A.cookie, { items })).statusCode).toBe(200);
const line = (p: Product, quantity: string) => ({ productId: p.id, unitId: p.units[0]!.id, quantity });
const sell = (items: object[], key: string = crypto.randomUUID()) =>
  h.request('POST', `${M}/${A.storeId}/pos-sales`, A.cookie, { items, paymentChannel: 'tunai' }, { 'idempotency-key': key });
const onHand = async (p: Product) => Number((await h.t.owner.db.select().from(h.s.productStock).where(eq(h.s.productStock.productId, p.id)))[0]!.onHand);
const costOf = async (itemId: string) => (await h.t.owner.db.select().from(h.s.orderItemCosts).where(eq(h.s.orderItemCosts.orderItemId, itemId)))[0]!.cost;
const outgoing = (itemId: string) => h.t.owner.db.select().from(h.s.stockMovements)
  .where(and(eq(h.s.stockMovements.orderItemId, itemId), eq(h.s.stockMovements.kind, 'keluar')));
const fresh = async (name: string, ingredients: Product[]) => {
  const dish = await create({ name, kind: 'satuan', unit: 'porsi', price: 15_000 });
  await setRecipe(dish, ingredients.map((p) => ({ ingredientId: p.id, quantity: '0.2' })));
  return dish;
};

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-resep-stok');
  rice = await create({ name: 'Beras', kind: 'timbang', unit: 'kg', isIngredient: true });
  egg = await create({ name: 'Telur', kind: 'satuan', unit: 'butir', isIngredient: true });
  sugar = await create({ name: 'Gula', kind: 'timbang', unit: 'kg', isIngredient: true });
  // Rice costs Rp10.000 a kilo and an egg Rp2.000.
  await stocked(rice, '10', 100_000);
  await stocked(egg, '20', 40_000);
  menu = await fresh('Nasi telur', []);
  await setRecipe(menu, [{ ingredientId: rice.id, quantity: '0.2' }, { ingredientId: egg.id, quantity: '1' }]);
}, 60_000);
afterAll(() => h?.close());

describe('a sale at the Kasir', () => {
  it('takes each ingredient out, leaves the menu itself alone, and writes the cost on the line', async () => {
    const [riceBefore, eggBefore] = [await onHand(rice), await onHand(egg)];
    const response = await sell([line(menu, '2')]);
    expect(response.statusCode, response.body).toBe(201);
    const order = response.json();
    expect(await onHand(rice)).toBeCloseTo(riceBefore - 0.4, 3);
    expect(await onHand(egg)).toBe(eggBefore - 2);
    expect(await onHand(menu)).toBe(0);
    expect(await outgoing(order.items[0].id)).toHaveLength(2);
    // Two portions: 0.4 kg of rice (Rp4.000) and 2 eggs (Rp4.000).
    expect(await costOf(order.items[0].id)).toBe(8_000);
  });

  it('still sells when an ingredient is out: the stock goes below zero and the cost is not known', async () => {
    const dish = await fresh('Bubur gula', [sugar]);
    const response = await sell([line(dish, '3')]);
    expect(response.statusCode, response.body).toBe(201);
    expect(await onHand(sugar)).toBeCloseTo(-0.6, 3);
    expect(await costOf(response.json().items[0].id)).toBeNull();
  });

  it('does not know the cost of a menu when any one ingredient was never bought', async () => {
    const dish = await fresh('Nasi manis', [rice, sugar]);
    const response = await sell([line(dish, '1')]);
    expect(response.statusCode).toBe(201);
    expect(await costOf(response.json().items[0].id)).toBeNull();
  });

  it('takes the ingredients once when the request is repeated', async () => {
    const key = crypto.randomUUID();
    const before = await onHand(egg);
    const first = await sell([line(menu, '1')], key);
    const again = await sell([line(menu, '1')], key);
    expect(again.json().id).toBe(first.json().id);
    expect(await onHand(egg)).toBe(before - 1);
  });

  it('skips an ingredient whose amount rounds to nothing', async () => {
    const dish = await create({ name: 'Beras timbang', kind: 'timbang', unit: 'kg', price: 20_000 });
    await setRecipe(dish, [{ ingredientId: rice.id, quantity: '0.4' }]);
    const before = await onHand(rice);
    const response = await sell([line(dish, '0.001')]);
    expect(response.statusCode, response.body).toBe(201);
    expect(await onHand(rice)).toBe(before);
  });

  it('brings every ingredient back when the sale is voided, even if the recipe changed since', async () => {
    const dish = await fresh('Nasi sebentar', []);
    await setRecipe(dish, [{ ingredientId: rice.id, quantity: '0.2' }, { ingredientId: egg.id, quantity: '1' }]);
    const [riceBefore, eggBefore] = [await onHand(rice), await onHand(egg)];
    const sale = (await sell([line(dish, '2')])).json();
    await setRecipe(dish, [{ ingredientId: rice.id, quantity: '0.9' }]);
    const voided = await h.request('POST', `${M}/${A.storeId}/pos-sales/${sale.id}/void`, A.cookie, { reason: 'Salah catat' });
    expect(voided.statusCode, voided.body).toBe(200);
    expect(await onHand(rice)).toBeCloseTo(riceBefore, 3);
    expect(await onHand(egg)).toBe(eggBefore);
    // What was written then is not rewritten by the new recipe.
    expect(await costOf(sale.items[0].id)).toBe(8_000);
  });
});

describe('an open bill', () => {
  const open = (items: object[]) => h.request('POST', `${M}/${A.storeId}/pos-bills`, A.cookie, { buyerName: 'Bu Ani', items }, { 'idempotency-key': crypto.randomUUID() });

  it('returns all ingredients of a line that is taken off, and keeps them out when the bill is paid', async () => {
    const [riceBefore, eggBefore] = [await onHand(rice), await onHand(egg)];
    const bill = await open([line(menu, '1'), line(menu, '1')]);
    expect(bill.statusCode, bill.body).toBe(201);
    const order = bill.json();
    expect(await onHand(egg)).toBe(eggBefore - 2);
    const taken = await h.request('POST', `${M}/${A.storeId}/pos-bills/${order.id}/items/${order.items[0].id}/cancel`, A.cookie);
    expect(taken.statusCode, taken.body).toBe(200);
    expect(await onHand(egg)).toBe(eggBefore - 1);
    expect(await onHand(rice)).toBeCloseTo(riceBefore - 0.2, 3);
    const paid = await h.request('POST', `${M}/${A.storeId}/pos-bills/${order.id}/pay`, A.cookie, { paymentChannel: 'tunai' }, { 'idempotency-key': crypto.randomUUID() });
    expect(paid.statusCode, paid.body).toBe(200);
    expect(await onHand(egg)).toBe(eggBefore - 1);
  });
});

describe('an online order picked up', () => {
  it('takes the ingredients out at the pickup', async () => {
    const slug = 'lapak-resep-stok';
    const placed = await h.app.inject({
      method: 'POST', url: `/v1/stores/${slug}/orders`, remoteAddress: '10.9.0.1',
      payload: { buyerName: 'Rina', buyerPhone: '+6281290299001', items: [line(menu, '2')] },
      headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
    });
    expect(placed.statusCode, placed.body).toBe(201);
    const order = placed.json();
    await h.confirmNumber(order.order.id);
    const act = (path: string, body?: object) => h.request('POST', `${M}/${A.storeId}/orders/${order.order.id}/${path}`, A.cookie, body);
    // A menu is priced of the day, so the owner confirms the price first.
    const confirmed = await act('confirm-price', { items: [{ itemId: order.order.items[0].id, status: 'tersedia', finalQuantity: '2' }] });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    await act('status', { status: 'disiapkan' });
    expect((await act('status', { status: 'siap_diambil' })).statusCode).toBe(200);
    const view = await h.app.inject({ method: 'GET', url: `/v1/orders/${order.order.id}`, headers: { 'x-order-token': order.trackingToken } });
    const eggBefore = await onHand(egg);
    const picked = await h.request('POST', `${M}/${A.storeId}/pickups`, A.cookie, { code: view.json().pickupCode, paymentChannel: 'tunai' });
    expect(picked.statusCode, picked.body).toBe(200);
    expect(await onHand(egg)).toBe(eggBefore - 2);
  });
});

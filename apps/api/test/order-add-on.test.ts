/** Adding goods to an order that is not ready yet: a new order, linked to the first, with its own code. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let noodles: { id: string; units: { id: string }[] };
const M = () => `/v1/merchant/stores/${A.storeId}`;
let ip = 0, n = 0;
const nextPhone = () => `+62812904${String(n++).padStart(5, '0')}`;
const items = () => [{ productId: noodles.id, unitId: noodles.units[0]!.id, quantity: '1' }];
const place = async () => {
  const response = await h.app.inject({
    method: 'POST', url: '/v1/stores/tambah-a/orders', remoteAddress: `10.5.0.${++ip}`,
    payload: { buyerName: 'Rina', buyerPhone: nextPhone(), items: items() }, headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
  });
  expect(response.statusCode, response.body).toBe(201);
  const { order, trackingToken } = response.json();
  await h.confirmNumber(order.id);
  return { order, token: trackingToken as string };
};
const add = (orderId: string, token: string) => h.app.inject({
  method: 'POST', url: `/v1/orders/${orderId}/add-on`, remoteAddress: `10.6.0.${++ip}`, payload: { items: items() },
  headers: { origin: WEB, 'x-order-token': token },
});
const get = (orderId: string, token: string) => h.app.inject({ method: 'GET', url: `/v1/orders/${orderId}`, headers: { 'x-order-token': token } });

beforeAll(async () => {
  h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  A = await h.store('tambah-a');
  const product = await h.request('POST', `${M()}/products`, A.cookie, { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '500' });
  noodles = product.json();
}, 60_000);
afterAll(() => h?.close());

describe('an add-on order', () => {
  it('becomes an order of its own, linked both ways, and the buyer is told on WhatsApp', async () => {
    const { order, token } = await place();
    expect((await get(order.id, token)).json().canAddOn).toBe(true);
    h.sent.length = 0;
    const made = await add(order.id, token);
    expect(made.statusCode, made.body).toBe(201);
    const child = made.json();
    expect(child.order.code).not.toBe(order.code);
    expect(child.order.parent).toEqual({ id: order.id, code: order.code });
    expect(child.order.phoneConfirmed).toBe(true);
    expect(child.order.canAddOn).toBe(false);
    expect(h.sent[0]!.text).toContain(`Tambahan untuk pesanan ${order.code}`);
    const first = (await get(order.id, token)).json();
    expect(first.addOns).toMatchObject([{ id: child.order.id, code: child.order.code }]);
    const board = (await h.request('GET', `${M()}/orders/${child.order.id}`, A.cookie)).json();
    expect(board.parent).toEqual({ id: order.id, code: order.code });
  });

  it('needs the first order’s link, and a number the buyer confirmed', async () => {
    const { order, token } = await place();
    expect((await add(order.id, 'salah')).statusCode).toBe(404);
    const fresh = await h.app.inject({
      method: 'POST', url: '/v1/stores/tambah-a/orders', remoteAddress: `10.7.0.${++ip}`,
      payload: { buyerName: 'Rina', buyerPhone: nextPhone(), items: items() }, headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
    });
    const unconfirmed = await add(fresh.json().order.id, fresh.json().trackingToken);
    expect([unconfirmed.statusCode, unconfirmed.json().error.code]).toEqual([409, 'nomor_belum_dikonfirmasi']);
    expect(token).toBeTruthy();
  });

  it('stops at 3 add-ons, and once the order is ready', async () => {
    const { order, token } = await place();
    for (let i = 0; i < 3; i++) expect((await add(order.id, token)).statusCode).toBe(201);
    const fourth = await add(order.id, token);
    expect([fourth.statusCode, fourth.json().error.code]).toEqual([409, 'tambahan_penuh']);
    expect((await get(order.id, token)).json().canAddOn).toBe(false);

    const other = await place();
    await h.t.owner.db.update(h.s.orders).set({ status: 'siap_diambil', finalTotal: 3500, pickupCode: '4321' }).where(eq(h.s.orders.id, other.order.id));
    expect((await get(other.order.id, other.token)).json().canAddOn).toBe(false);
    const late = await add(other.order.id, other.token);
    expect([late.statusCode, late.json().error.code]).toEqual([409, 'tidak_bisa_ditambah']);
  });

  it('is refused for a blocked number, and is not counted among the open orders', async () => {
    const { order, token } = await place();
    const phone = (await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, order.id)))[0]!.buyerPhone;
    for (let i = 0; i < 3; i++) expect((await add(order.id, token)).statusCode).toBe(201);
    // Three add-ons do not fill the number's three open orders: it can still make orders of its own.
    const own = await h.app.inject({
      method: 'POST', url: '/v1/stores/tambah-a/orders', remoteAddress: `10.8.0.${++ip}`,
      payload: { buyerName: 'Rina', buyerPhone: phone, items: items() }, headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
    });
    expect(own.statusCode, own.body).toBe(201);
    const other = await place();
    const otherPhone = (await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, other.order.id)))[0]!.buyerPhone;
    expect((await h.request('POST', `${M()}/blocked-numbers`, A.cookie, { phone: otherPhone })).statusCode).toBe(201);
    const refused = await add(other.order.id, other.token);
    expect([refused.statusCode, refused.json().error.code]).toEqual([403, 'nomor_diblokir']);
  });

  it('works from a link opened without signing in, for an order made while signed in', async () => {
    const { order, token } = await place();
    await h.t.owner.db.update(h.s.orders).set({ buyerUserId: A.owner.id }).where(eq(h.s.orders.id, order.id));
    const made = await add(order.id, token);
    expect(made.statusCode, made.body).toBe(201);
  });

  it('does not pass 3 add-ons when sent at the same time', async () => {
    const { order, token } = await place();
    const answers = await Promise.all(Array.from({ length: 6 }, () => add(order.id, token)));
    expect(answers.filter((a) => a.statusCode === 201)).toHaveLength(3);
    expect(answers.filter((a) => a.statusCode === 409)).toHaveLength(3);
  });

  it('does not pass 3 open orders for a number when sent at the same time', async () => {
    const buyerPhone = nextPhone();
    const send = () => h.app.inject({
      method: 'POST', url: '/v1/stores/tambah-a/orders', remoteAddress: `10.8.1.${++ip}`,
      payload: { buyerName: 'Rina', buyerPhone, items: items() }, headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
    });
    const answers = await Promise.all(Array.from({ length: 6 }, send));
    expect(answers.filter((a) => a.statusCode === 201)).toHaveLength(3);
    // Refused either by the open-order limit or by the hourly one; never a fourth open order.
    expect(answers.filter((a) => a.statusCode === 429)).toHaveLength(3);
  });
});

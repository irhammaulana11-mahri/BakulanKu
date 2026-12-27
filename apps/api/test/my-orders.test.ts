/** "Pesanan saya": a signed-in buyer sees the orders of the number that signed in, and nobody else's. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let ip = 0, n = 0;
const nextPhone = () => `+6281291${String(Math.floor(Math.random() * 90) + 10)}${String(n++).padStart(4, '0')}`;
const place = async (buyerPhone: string) => {
  const product = (await h.request('POST', `/v1/merchant/stores/${A.storeId}/products`, A.cookie, { name: `Mi ${n}`, kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '50' })).json();
  const r = await h.app.inject({
    method: 'POST', url: '/v1/stores/saya-a/orders', remoteAddress: `10.8.1.${++ip}`, headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
    payload: { buyerName: 'Rina', buyerPhone, items: [{ productId: product.id, unitId: product.units[0].id, quantity: '1' }] },
  });
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as { order: { id: string; code: string }; trackingToken: string };
};
/** A buyer who signed in with this number (the sign-in itself, with its code, is tested in the auth suites). */
const buyerWith = async (phone: string) => {
  const { user, cookie } = await h.member(A.storeId, 'pembeli');
  await h.t.owner.db.update(h.s.users).set({ phone }).where(eq(h.s.users.id, user.id));
  return cookie;
};

beforeAll(async () => {
  h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  A = await h.store('saya-a');
}, 60_000);
afterAll(() => h?.close());

describe('GET /v1/me/orders', () => {
  it('gives the orders of the signed-in number, each with a link that opens it, and no one else\'s', async () => {
    const mine = nextPhone();
    const first = await place(mine);
    const second = await place(mine);
    await place(nextPhone());
    const cookie = await buyerWith(mine);
    const res = await h.request('GET', '/v1/me/orders', cookie);
    expect(res.statusCode, res.body).toBe(200);
    const orders = res.json().orders as { orderId: string; trackingToken: string; code: string; storeSlug: string }[];
    expect(orders.map((o) => o.code).sort()).toEqual([first.order.code, second.order.code].sort());
    expect(orders.every((o) => o.storeSlug === 'saya-a')).toBe(true);
    for (const o of orders) {
      const opened = await h.app.inject({ method: 'GET', url: `/v1/orders/${o.orderId}`, headers: { 'x-order-token': o.trackingToken } });
      expect(opened.statusCode).toBe(200);
    }
  });

  it('keeps the same 30-day window and order as "Cari pesanan saya": running first, an older finished one left out', async () => {
    const mine = nextPhone();
    const old = await place(mine);
    await h.t.owner.db.update(h.s.orders).set({ status: 'selesai', finalTotal: 3500, createdAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(h.s.orders.id, old.order.id));
    const done = await place(mine);
    await h.t.owner.db.update(h.s.orders).set({ status: 'selesai', finalTotal: 3500, createdAt: new Date(Date.now() - 86_400_000) }).where(eq(h.s.orders.id, done.order.id));
    const running = await place(mine);
    const res = await h.request('GET', '/v1/me/orders', await buyerWith(mine));
    expect(res.json().orders.map((o: { code: string }) => o.code)).toEqual([running.order.code, done.order.code]);
  });

  it('tells every cache not to keep the answer, since it holds links to orders', async () => {
    const res = await h.request('GET', '/v1/me/orders', await buyerWith(nextPhone()));
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('gives an empty list to a number with no order', async () => {
    const res = await h.request('GET', '/v1/me/orders', await buyerWith(nextPhone()));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ orders: [] });
  });

  it('refuses a request with no session', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/v1/me/orders', headers: { origin: WEB } });
    expect(res.statusCode).toBe(401);
  });

  it('does not take the number from the request: a number in the query is ignored', async () => {
    const other = nextPhone();
    await place(other);
    const res = await h.request('GET', `/v1/me/orders?phone=${encodeURIComponent(other)}`, await buyerWith(nextPhone()));
    expect(res.statusCode).toBe(200);
    expect(res.json().orders).toEqual([]);
  });
});

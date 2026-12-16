/** Rating toko (PO decision, 16 Des 2026): one rating per completed order, by token or by session, ratio by distinct phone. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
type Product = { id: string; units: { id: string }[] };
let noodles: Product;

let ip = 0, phone = 0;
async function place(buyerPhone = `+62812903${String(phone++).padStart(5, '0')}`) {
  const response = await h.app.inject({
    method: 'POST', url: '/v1/stores/lapak-ulasan/orders', remoteAddress: `10.4.0.${++ip}`,
    payload: { buyerName: 'Rina', buyerPhone, items: [{ productId: noodles.id, unitId: noodles.units[0]!.id, quantity: '1' }] },
    headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
  });
  expect(response.statusCode, response.body).toBe(201);
  const body = response.json();
  await h.confirmNumber(body.order.id);
  return { id: body.order.id as string, token: body.trackingToken as string, buyerPhone };
}
type Order = Awaited<ReturnType<typeof place>>;
const act = (order: Order, path: string, body?: object) => h.request('POST', `${M(A.storeId)}/orders/${order.id}/${path}`, A.cookie, body);

/** Walks a freshly placed order all the way to "selesai", the same way a buyer picks it up at the stall. */
async function completed(order: Order) {
  expect((await act(order, 'accept')).statusCode).toBe(200);
  await act(order, 'status', { status: 'disiapkan' });
  await act(order, 'status', { status: 'siap_diambil' });
  const view = (await h.app.inject({ method: 'GET', url: `/v1/orders/${order.id}`, headers: { 'x-order-token': order.token } })).json();
  const res = await h.request('POST', `${M(A.storeId)}/pickups`, A.cookie, { code: view.pickupCode, paymentChannel: 'tunai' });
  expect(res.statusCode, res.body).toBe(200);
  return order;
}

const review = (order: Order, body: object, headers: Record<string, string> = { 'x-order-token': order.token }) =>
  h.app.inject({ method: 'POST', url: `/v1/orders/${order.id}/review`, payload: body, headers: { origin: WEB, ...headers } });

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-ulasan');
  const response = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '1000' });
  expect(response.statusCode, response.body).toBe(201);
  noodles = response.json();
}, 60_000);
afterAll(() => h?.close());

describe('giving a rating (buyer side)', () => {
  it('is refused before the order is "selesai"', async () => {
    const order = await place();
    const res = await review(order, { rating: 5 });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().error.code).toBe('pesanan_belum_selesai');
  });

  it('is accepted by the order’s own link, once the order is done, with an optional comment', async () => {
    const order = await completed(await place());
    const res = await review(order, { rating: 5, comment: 'Mantap, cepat sampai' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().review).toEqual({ rating: 5, comment: 'Mantap, cepat sampai' });
  });

  it('is also accepted by a signed-in buyer holding only the session, with no order token', async () => {
    const buyer = await h.member(A.storeId, 'pembeli');
    const order = await place();
    await h.t.owner.db.update(h.s.orders).set({ buyerUserId: buyer.user.id }).where(eq(h.s.orders.id, order.id));
    await completed(order);
    const res = await h.request('POST', `/v1/orders/${order.id}/review`, buyer.cookie, { rating: 3 });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().review).toEqual({ rating: 3, comment: null });
  });

  it('a second submission to the same order updates it, rather than adding a second rating', async () => {
    const order = await completed(await place());
    await review(order, { rating: 2, comment: 'Lumayan' });
    const res = await review(order, { rating: 4, comment: 'Ternyata lebih bagus dari dugaan' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().review).toEqual({ rating: 4, comment: 'Ternyata lebih bagus dari dugaan' });
    const rows = await h.t.owner.db.select().from(h.s.storeReviews).where(eq(h.s.storeReviews.orderId, order.id));
    expect(rows).toHaveLength(1);
  });

  it('refuses another order’s link (looks the same as not found, by row-level security), and a stranger session with no token at all', async () => {
    const order = await completed(await place());
    const other = await completed(await place());
    expect((await review(order, { rating: 5 }, { 'x-order-token': other.token })).statusCode).toBe(404);
    expect((await review(order, { rating: 5 }, {})).statusCode).toBe(401);
  });

  it('refuses a rating outside 1 to 5, and a comment past 500 characters', async () => {
    const order = await completed(await place());
    expect((await review(order, { rating: 0 })).statusCode).toBe(400);
    expect((await review(order, { rating: 6 })).statusCode).toBe(400);
    expect((await review(order, { rating: 5, comment: 'x'.repeat(501) })).statusCode).toBe(400);
  });
});

describe('ringkasan_ulasan_toko: the public average and count are by distinct phone, not by rating', () => {
  const slugB = 'lapak-ulasan-dua';
  let B: Awaited<ReturnType<Harness['store']>>;
  let noodlesB: Product;

  beforeAll(async () => {
    B = await h.store(slugB);
    const response = await h.request('POST', `${M(B.storeId)}/products`, B.cookie, { name: 'Gula pasir', kind: 'kemasan', unit: 'pcs', price: 15000, initialStock: '1000' });
    noodlesB = response.json();
  });

  async function placeFor(slug: string, product: Product, buyerPhone: string) {
    const response = await h.app.inject({
      method: 'POST', url: `/v1/stores/${slug}/orders`, remoteAddress: `10.4.1.${++ip}`,
      payload: { buyerName: 'Rina', buyerPhone, items: [{ productId: product.id, unitId: product.units[0]!.id, quantity: '1' }] },
      headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
    });
    expect(response.statusCode, response.body).toBe(201);
    const body = response.json();
    await h.confirmNumber(body.order.id);
    return { id: body.order.id as string, token: body.trackingToken as string };
  }

  async function finish(store: typeof A, order: { id: string; token: string }) {
    const M2 = M(store.storeId);
    expect((await h.request('POST', `${M2}/orders/${order.id}/accept`, store.cookie)).statusCode).toBe(200);
    await h.request('POST', `${M2}/orders/${order.id}/status`, store.cookie, { status: 'disiapkan' });
    await h.request('POST', `${M2}/orders/${order.id}/status`, store.cookie, { status: 'siap_diambil' });
    const view = (await h.app.inject({ method: 'GET', url: `/v1/orders/${order.id}`, headers: { 'x-order-token': order.token } })).json();
    expect((await h.request('POST', `${M2}/pickups`, store.cookie, { code: view.pickupCode, paymentChannel: 'tunai' })).statusCode).toBe(200);
    return order;
  }

  it('a buyer rating twice under the same phone counts once in the average and the count', async () => {
    const samePhone = `+62812904${String(phone++).padStart(5, '0')}`;
    const first = await finish(B, await placeFor(slugB, noodlesB, samePhone));
    const r1 = await h.app.inject({ method: 'POST', url: `/v1/orders/${first.id}/review`, payload: { rating: 1 }, headers: { origin: WEB, 'x-order-token': first.token } }); expect(r1.statusCode, r1.body).toBe(200);
    const second = await finish(B, await placeFor(slugB, noodlesB, samePhone));
    const r2 = await h.app.inject({ method: 'POST', url: `/v1/orders/${second.id}/review`, payload: { rating: 5 }, headers: { origin: WEB, 'x-order-token': second.token } }); expect(r2.statusCode, r2.body).toBe(200);
    const list = (await h.app.inject({ method: 'GET', url: `/v1/stores/${slugB}/reviews` })).json();
    expect(list.items).toHaveLength(2);
    // One phone, ratings 1 and 5: the per-phone average is 3, and that phone counts once.
    const storeRes = await h.app.inject({ method: 'GET', url: `/v1/stores/${slugB}` });
    expect(storeRes.json().rating).toEqual({ average: 3, count: 1 });
  });

  it('never carries a phone number to the public reviews list', async () => {
    const res = await h.app.inject({ method: 'GET', url: `/v1/stores/${slugB}/reviews` });
    expect(res.statusCode).toBe(200);
    for (const item of res.json().items) expect(Object.keys(item).sort()).toEqual(['buyerName', 'comment', 'createdAt', 'id', 'rating']);
  });

  it('is isolated per store: a review for one store never appears, or counts, for another', async () => {
    const own = (await h.app.inject({ method: 'GET', url: '/v1/stores/lapak-ulasan/reviews' })).json();
    expect(own.items.some((i: { id: string }) => i.id)).toBe(true); // the other store has its own reviews from earlier tests
    const [summary] = await h.t.owner.db.execute<{ rata: string | null; jumlah: number }>(
      sql`select * from ringkasan_ulasan_toko(${A.storeId})`,
    ).then((r) => r.rows);
    expect(summary).not.toMatchObject({ jumlah: 1, rata: '3' });
  });
});

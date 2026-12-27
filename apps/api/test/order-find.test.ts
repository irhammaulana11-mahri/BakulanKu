/** "Cari pesanan saya": a buyer who lost the link proves the number with a WhatsApp code and gets the running orders and the last 30 days of finished ones. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: Awaited<ReturnType<Harness['store']>>;
let ip = 0, n = 0;
// The code limits live in Redis under the phone: a number is not reused between runs.
const run = String(Math.floor(Math.random() * 90) + 10);
const nextPhone = () => `+6281290${run}${String(n++).padStart(4, '0')}`;
const post = (url: string, payload: object) => h.app.inject({ method: 'POST', url, payload, headers: { origin: WEB }, remoteAddress: `10.9.0.${++ip}` });
const codeFor = (phone: string) => /\b(\d{6})\b/.exec(h.otpSent.filter((m) => m.to === phone).at(-1)!.text)![1]!;
const place = async (slug: string, store: typeof A, buyerPhone: string) => {
  const product = (await h.request('POST', `/v1/merchant/stores/${store.storeId}/products`, store.cookie, { name: `Mi ${slug}`, kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '50' })).json();
  const r = await h.app.inject({
    method: 'POST', url: `/v1/stores/${slug}/orders`, remoteAddress: `10.9.1.${++ip}`, headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
    payload: { buyerName: 'Rina', buyerPhone, items: [{ productId: product.id, unitId: product.units[0].id, quantity: '1' }] },
  });
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as { order: { id: string; code: string }; trackingToken: string };
};

beforeAll(async () => {
  h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  A = await h.store('cari-a');
  B = await h.store('cari-b');
}, 60_000);
afterAll(() => h?.close());

describe('finding orders with a code', () => {
  it('gives the running orders of the number, at every store, each with a link that opens it', async () => {
    const phone = nextPhone();
    const first = await place('cari-a', A, phone);
    const second = await place('cari-b', B, phone);
    await place('cari-a', A, nextPhone());
    expect((await post('/v1/orders/find/request', { phone })).statusCode).toBe(200);
    expect(h.otpSent.at(-1)!.text).toMatch(/jangan/i);
    const found = await post('/v1/orders/find/verify', { phone, code: codeFor(phone) });
    expect(found.statusCode, found.body).toBe(200);
    const orders = found.json().orders as { orderId: string; trackingToken: string; code: string }[];
    expect(orders.map((o) => o.code).sort()).toEqual([first.order.code, second.order.code].sort());
    for (const o of orders) {
      const opened = await h.app.inject({ method: 'GET', url: `/v1/orders/${o.orderId}`, headers: { 'x-order-token': o.trackingToken } });
      expect(opened.statusCode).toBe(200);
    }
    expect(found.headers['set-cookie']).toBeUndefined();
  });

  it('lists finished and cancelled orders of the last 30 days after the running ones, with the store to order from again', async () => {
    const phone = nextPhone();
    const cancelled = await place('cari-a', A, phone);
    await h.t.owner.db.update(h.s.orders).set({ status: 'dibatalkan', cancelledBy: 'pembeli', createdAt: new Date(Date.now() - 3 * 86_400_000) }).where(eq(h.s.orders.id, cancelled.order.id));
    const finished = await place('cari-b', B, phone);
    // The app's clock is fixed in these tests, so the times that decide the order are set here, on the database's clock.
    await h.t.owner.db.update(h.s.orders).set({ status: 'selesai', finalTotal: 3500, createdAt: new Date(Date.now() - 86_400_000) }).where(eq(h.s.orders.id, finished.order.id));
    const old = await place('cari-a', A, phone);
    await h.t.owner.db.update(h.s.orders).set({ status: 'selesai', finalTotal: 3500, createdAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(h.s.orders.id, old.order.id));
    const running = await place('cari-a', A, phone);
    await post('/v1/orders/find/request', { phone });
    const found = await post('/v1/orders/find/verify', { phone, code: codeFor(phone) });
    expect(found.statusCode, found.body).toBe(200);
    const orders = found.json().orders as { code: string; status: string; storeSlug: string }[];
    // The running order comes first; the 31-day-old one is left out.
    expect(orders.map((o) => o.code)).toEqual([running.order.code, finished.order.code, cancelled.order.code]);
    expect(orders.map((o) => o.storeSlug)).toEqual(['cari-a', 'cari-b', 'cari-a']);
    expect(orders.map((o) => o.status)).toEqual(['baru', 'selesai', 'dibatalkan']);
  });

  it('still leaves out add-ons and Kasir sales', async () => {
    const phone = nextPhone();
    const running = await place('cari-a', A, phone);
    await h.confirmNumber(running.order.id);
    const product = (await h.t.owner.db.select().from(h.s.orderItems).where(eq(h.s.orderItems.orderId, running.order.id)))[0]!;
    const extra = await h.app.inject({
      method: 'POST', url: `/v1/orders/${running.order.id}/add-on`, remoteAddress: `10.9.2.${++ip}`, headers: { origin: WEB, 'x-order-token': running.trackingToken },
      payload: { items: [{ productId: product.productId, unitId: product.unitId, quantity: '1' }] },
    });
    expect(extra.statusCode, extra.body).toBe(201);
    await h.t.owner.db.insert(h.s.orders).values({
      storeId: A.storeId, buyerName: 'Rina', buyerPhone: phone, source: 'kasir', status: 'selesai', estimatedTotal: 1, finalTotal: 1, trackingTokenHash: crypto.randomUUID(),
    });
    await post('/v1/orders/find/request', { phone });
    const found = await post('/v1/orders/find/verify', { phone, code: codeFor(phone) });
    expect(found.json().orders.map((o: { code: string }) => o.code)).toEqual([running.order.code]);
  });

  it('sends a code to a number that has only finished orders', async () => {
    const phone = nextPhone();
    const done = await place('cari-a', A, phone);
    await h.t.owner.db.update(h.s.orders).set({ status: 'selesai', finalTotal: 3500 }).where(eq(h.s.orders.id, done.order.id));
    h.otpSent.length = 0;
    expect((await post('/v1/orders/find/request', { phone })).statusCode).toBe(200);
    expect(h.otpSent.map((m) => m.to)).toEqual([phone]);
  });

  it('answers the same for a number with no order, and sends it nothing', async () => {
    const known = nextPhone();
    await place('cari-a', A, known);
    const stranger = nextPhone();
    h.otpSent.length = 0;
    const answers = await Promise.all([known, stranger].map((phone) => post('/v1/orders/find/request', { phone })));
    expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
    expect(answers[0]!.json()).toEqual(answers[1]!.json());
    expect(h.otpSent.map((m) => m.to)).toEqual([known]);
  });

  it('refuses a wrong code with the tries left, and a code of another purpose or number', async () => {
    const phone = nextPhone();
    await place('cari-a', A, phone);
    await post('/v1/orders/find/request', { phone });
    const code = codeFor(phone);
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    const refused = await post('/v1/orders/find/verify', { phone, code: wrong });
    expect([refused.statusCode, refused.json().error.code]).toEqual([400, 'kode_salah']);
    const other = await post('/v1/orders/find/verify', { phone: nextPhone(), code });
    expect(other.statusCode).toBe(400);
    // A sign-in code for the same number does not open the list.
    await post('/v1/auth/otp/request', { phone });
    const login = codeFor(phone);
    const cross = await post('/v1/orders/find/verify', { phone, code: login === code ? wrong : login });
    expect(cross.statusCode).toBe(400);
    expect((await post('/v1/orders/find/verify', { phone, code })).statusCode).toBe(200);
    expect((await post('/v1/orders/find/verify', { phone, code })).statusCode).toBe(400);
  });

  it('asks to wait when a code is requested again too soon', async () => {
    const phone = nextPhone();
    await post('/v1/orders/find/request', { phone });
    const again = await post('/v1/orders/find/request', { phone });
    expect([again.statusCode, again.json().error.code]).toEqual([429, 'terlalu_sering']);
  });

  it('does not list a Kasir sale of the number, and does not send it a code', async () => {
    const phone = nextPhone();
    await h.t.owner.db.insert(h.s.orders).values({
      storeId: A.storeId, buyerName: 'Rina', buyerPhone: phone, source: 'kasir', estimatedTotal: 1, trackingTokenHash: crypto.randomUUID(),
    });
    h.otpSent.length = 0;
    expect((await post('/v1/orders/find/request', { phone })).statusCode).toBe(200);
    expect(h.otpSent).toEqual([]);
  });

  it('does not open the other way round: a find code does not sign in', async () => {
    const phone = nextPhone();
    await place('cari-a', A, phone);
    await post('/v1/orders/find/request', { phone });
    const refused = await post('/v1/auth/otp/verify', { phone, code: codeFor(phone) });
    expect(refused.statusCode).toBe(400);
    expect(refused.headers['set-cookie']).toBeUndefined();
  });

  it('spends the code after 5 wrong tries', async () => {
    const phone = nextPhone();
    await place('cari-a', A, phone);
    await post('/v1/orders/find/request', { phone });
    const code = codeFor(phone);
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    for (let i = 0; i < 5; i++) expect((await post('/v1/orders/find/verify', { phone, code: wrong })).statusCode).toBe(400);
    const late = await post('/v1/orders/find/verify', { phone, code });
    expect([late.statusCode, late.json().error.code]).toEqual([400, 'kode_tidak_berlaku']);
  });

  it('limits the codes asked for one number in an hour', async () => {
    const phone = nextPhone();
    await place('cari-a', A, phone);
    let refused = 0;
    for (let i = 0; i < 8; i++) {
      h.clock.now = new Date(h.clock.now.getTime());
      const r = await post('/v1/orders/find/request', { phone });
      if (r.statusCode === 429) refused++;
    }
    expect(refused).toBeGreaterThan(0);
  });
});

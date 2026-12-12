/** C12 + T18: buyers order without an account, follow the order by a secret link, and may cancel it. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
type Product = { id: string; units: { id: string; name: string }[] };
let noodles: Product, rice: Product, cigarettes: Product, soap: Product;
const unit = (p: Product, name: string) => ({ productId: p.id, unitId: p.units.find((u) => u.name === name)!.id });

let ip = 0, phone = 0;
const nextPhone = () => `+62812900${String(phone++).padStart(5, '0')}`;
const body = (items: object[], extra: object = {}) => ({ buyerName: 'Rina', buyerPhone: nextPhone(), items, ...extra });
const order = (payload: object, headers: Record<string, string> = {}, slug = 'toko-pesan') => h.app.inject({
  method: 'POST', url: `/v1/stores/${slug}/orders`, payload, remoteAddress: `10.1.${Math.floor(ip / 250)}.${++ip % 250}`,
  headers: { origin: WEB, 'idempotency-key': crypto.randomUUID(), ...headers },
});
const view = (id: string, token: string) => h.app.inject({ method: 'GET', url: `/v1/orders/${id}`, headers: { 'x-order-token': token } });
const cancel = (id: string, token: string) => h.app.inject({
  method: 'POST', url: `/v1/orders/${id}/cancel`, payload: { reason: 'Tidak jadi' }, headers: { origin: WEB, 'x-order-token': token },
});
const placed = async (items: object[], extra: object = {}) => {
  const response = await order(body(items, extra));
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
};
/** A number this store already finished an order for: it needs no confirmation from the buyer. */
const known = (buyerPhone: string) => h.t.owner.db.insert(h.s.orders).values({
  storeId: A.storeId, buyerName: 'Rina', buyerPhone, source: 'web', estimatedTotal: 1, finalTotal: 1, status: 'selesai',
  completedAt: new Date(), trackingTokenHash: crypto.randomUUID(),
});
const storeSet = (values: object) => h.t.owner.db.update(h.s.stores).set(values).where(eq(h.s.stores.id, A.storeId));

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('toko-pesan');
  await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
  const categories = (await h.request('GET', `${M(A.storeId)}/categories`, A.cookie)).json().items;
  const create = async (payload: object) => {
    const response = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, payload);
    expect(response.statusCode, response.body).toBe(201);
    return response.json() as Product;
  };
  noodles = await create({
    name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '100',
    units: [{ name: 'dus', content: '40', price: 120000 }], wholesale: { price: 3300, minQuantity: '10' },
  });
  rice = await create({ name: 'Beras curah', kind: 'timbang', unit: 'kg', price: 13000 });
  soap = await create({ name: 'Sabun', kind: 'kemasan', unit: 'pcs', price: 4000 });
  cigarettes = await create({
    name: 'Kretek 12', kind: 'kemasan', unit: 'bungkus', price: 25000, initialStock: '20',
    categoryId: categories.find((c: { name: string }) => c.name === 'Rokok & tembakau').id,
  });
}, 60_000);
afterAll(() => h?.close());

describe('placing an order', () => {
  it('prices every line on the server, wholesale and weighed rounding included', async () => {
    const { order: made, trackingToken } = await placed(
      [{ ...unit(noodles, 'pcs'), quantity: '10', allowSubstitute: true }, { ...unit(rice, 'kg'), quantity: '0.255' }],
      { note: 'Bungkus rapi' });
    expect(trackingToken.length).toBeGreaterThanOrEqual(32);
    expect(made).toMatchObject({
      status: 'baru', storeName: 'toko-pesan', buyerName: 'Rina', source: 'web', paymentMethod: 'bayar_saat_ambil',
      estimatedTotal: 33000 + 3300, finalTotal: null, pickupCode: null, note: 'Bungkus rapi',
      history: [{ status: 'baru' }],
    });
    expect(made.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ productName: 'Mi goreng', unit: 'pcs', unitPrice: 3300, estimatedSubtotal: 33000, allowSubstitute: true }),
      expect.objectContaining({ productName: 'Beras curah', unit: 'kg', unitPrice: 13000, estimatedSubtotal: 3300, requestedQuantity: '0.255' }),
    ]));
    const [stored] = await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, made.id));
    expect(stored!.trackingTokenHash).not.toBe(trackingToken);
  });

  it('never takes a price from the buyer', async () => {
    const response = await order(body([{ ...unit(noodles, 'pcs'), quantity: '1', unitPrice: 1 }]));
    expect(response.statusCode).toBe(400);
  });

  it('refuses tobacco, unavailable goods, fractions of counted goods and foreign units', async () => {
    const cases: [object, number, string][] = [
      [{ ...unit(cigarettes, 'bungkus'), quantity: '1' }, 400, 'barang_tidak_tersedia'],
      [{ ...unit(soap, 'pcs'), quantity: '1' }, 409, 'barang_habis'],
      [{ ...unit(noodles, 'pcs'), quantity: '1.5' }, 400, 'jumlah_pecahan'],
      [{ productId: noodles.id, unitId: rice.units[0]!.id, quantity: '1' }, 400, 'barang_tidak_tersedia'],
    ];
    for (const [item, status, code] of cases) {
      const response = await order(body([item]));
      expect([response.statusCode, response.json().error?.code], code).toEqual([status, code]);
    }
  });

  it('refuses a store that is closed for online orders, or does not exist', async () => {
    await storeSet({ acceptsOnlineOrders: false });
    const closed = await order(body([{ ...unit(noodles, 'pcs'), quantity: '1' }]));
    await storeSet({ acceptsOnlineOrders: true });
    expect(closed.json().error.code).toBe('toko_tidak_menerima');
    const missing = await order(body([{ ...unit(noodles, 'pcs'), quantity: '1' }]), {}, 'tidak-ada');
    expect(missing.statusCode).toBe(404);
  });

  it('sending the same request again returns the same order and link', async () => {
    const payload = body([{ ...unit(noodles, 'pcs'), quantity: '2' }]);
    const key = { 'idempotency-key': 'pesan-ulang-0001' };
    const first = await order(payload, key);
    const again = await order(payload, key);
    expect(again.statusCode).toBe(201);
    expect(again.json()).toEqual(first.json());
    const rows = await h.t.owner.db.select().from(h.s.orders)
      .where(and(eq(h.s.orders.storeId, A.storeId), eq(h.s.orders.buyerPhone, payload.buyerPhone)));
    expect(rows).toHaveLength(1);
    const reused = await order({ ...payload, items: [{ ...unit(noodles, 'pcs'), quantity: '3' }] }, key);
    expect(reused.json().error.code).toBe('kunci_dipakai');
  });

  it('accepts packaged goods by itself when the store allows it and stock covers them', async () => {
    await storeSet({ autoAccept: true });
    const buyerPhone = nextPhone();
    await known(buyerPhone);
    const { order: made } = await placed([{ ...unit(noodles, 'pcs'), quantity: '1' }], { buyerPhone });
    await storeSet({ autoAccept: false });
    expect(made).toMatchObject({ status: 'bayar_saat_ambil', finalTotal: 3500 });
  });

  it('tells the buyer, on WhatsApp, what was ordered, once, with the link to follow it', async () => {
    h.sent.length = 0;
    const payload = body([{ ...unit(noodles, 'pcs'), quantity: '2' }, { ...unit(rice, 'kg'), quantity: '0.5' }]);
    const key = crypto.randomUUID();
    const first = await order(payload, { 'idempotency-key': key });
    expect(first.statusCode).toBe(201);
    const { order: made, trackingToken } = first.json();
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ to: payload.buyerPhone, storeId: A.storeId });
    const text = h.sent[0]!.text;
    expect(text).toContain(made.code);
    expect(text).toContain(`${WEB}/lacak`);
    expect(text).toContain('• Mi goreng 2 pcs');
    expect(text).toContain('• Beras curah 0,5 kg');
    expect(text).toContain('Perkiraan total: Rp13.500');
    expect(text).toContain(`/pesanan/${made.id}#t=${trackingToken}`);
    // The same request again is the same order: no second message.
    expect((await order(payload, { 'idempotency-key': key })).statusCode).toBe(201);
    expect(h.sent).toHaveLength(1);
  });

  it('says the price is settled when the store accepted the order at once', async () => {
    await storeSet({ autoAccept: true });
    const buyerPhone = nextPhone();
    await known(buyerPhone);
    h.sent.length = 0;
    const { order: made } = await placed([{ ...unit(noodles, 'pcs'), quantity: '1' }], { buyerPhone });
    await storeSet({ autoAccept: false });
    expect(made.status).toBe('bayar_saat_ambil');
    expect(h.sent[0]!.text).toContain('Total: Rp3.500');
    expect(h.sent[0]!.text).not.toMatch(/menimbang dulu/);
  });

  it('limits how many orders one phone number can send', async () => {
    const buyerPhone = nextPhone();
    const send = () => order(body([{ ...unit(noodles, 'pcs'), quantity: '1' }], { buyerPhone }));
    for (let i = 0; i < 5; i++) {
      const sent = await send();
      expect(sent.statusCode).toBe(201);
      // Finished, so the limit on open orders is not what is being tested here.
      await h.t.owner.db.update(h.s.orders).set({ status: 'dibatalkan', cancelledBy: 'pembeli' }).where(eq(h.s.orders.id, sent.json().order.id));
    }
    const sixth = await send();
    expect([sixth.statusCode, sixth.json().error.code]).toEqual([429, 'terlalu_sering']);
  });

  it('refuses the 101st order of the month on Pemula with a friendly message', async () => {
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula', trialEndsAt: null }).where(eq(h.s.subscriptions.storeId, A.storeId));
    await h.t.owner.db.insert(h.s.orders).values(Array.from({ length: 100 }, () => ({
      storeId: A.storeId, buyerName: 'X', buyerPhone: '+6281200000995', source: 'web' as const, estimatedTotal: 1,
      trackingTokenHash: crypto.randomUUID(), createdAt: h.clock.now,
    })));
    const response = await order(body([{ ...unit(noodles, 'pcs'), quantity: '1' }]));
    expect([response.statusCode, response.json().error.code]).toEqual([409, 'pesanan_penuh']);
    expect(response.json().error.message).toContain('WhatsApp');
  });
});

describe('following and cancelling', () => {
  beforeAll(() => h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId)));

  it('shows the order only with its own link', async () => {
    const one = await placed([{ ...unit(noodles, 'pcs'), quantity: '1' }]);
    const two = await placed([{ ...unit(noodles, 'pcs'), quantity: '1' }]);
    expect((await view(one.order.id, one.trackingToken)).json()).toEqual(one.order);
    for (const token of [two.trackingToken, 'salah-sama-sekali']) {
      const response = await view(one.order.id, token);
      expect([response.statusCode, response.json().error.code]).toEqual([404, 'pesanan_tidak_ditemukan']);
    }
  });

  it('shows the pickup code only while the order waits to be picked up', async () => {
    const made = await placed([{ ...unit(noodles, 'pcs'), quantity: '1' }]);
    const set = (status: 'siap_diambil' | 'selesai') => h.t.owner.db.update(h.s.orders)
      .set({ status, finalTotal: 3500, pickupCode: '4821' }).where(eq(h.s.orders.id, made.order.id));
    await set('siap_diambil');
    expect((await view(made.order.id, made.trackingToken)).json().pickupCode).toBe('4821');
    await set('selesai');
    expect((await view(made.order.id, made.trackingToken)).json().pickupCode).toBeNull();
  });

  it('can be cancelled by the buyer until it is being prepared', async () => {
    const made = await placed([{ ...unit(noodles, 'pcs'), quantity: '1' }]);
    const response = await cancel(made.order.id, made.trackingToken);
    expect(response.json()).toMatchObject({ status: 'dibatalkan' });
    expect(response.json().history.map((x: { status: string }) => x.status)).toEqual(['baru', 'dibatalkan']);
    const again = await cancel(made.order.id, made.trackingToken);
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'tidak_bisa_dibatalkan']);
    const other = await cancel(made.order.id, 'token-orang-lain');
    expect(other.statusCode).toBe(404);
  });
});

describe('following an order by its code', () => {
  const lookup = (payload: object, remote = `10.9.${Math.floor(++ip / 250)}.${ip % 250}`) => h.app.inject({
    method: 'POST', url: '/v1/orders/lookup', payload, remoteAddress: remote, headers: { origin: WEB },
  });

  it('gives each order a short code, and shows it to the buyer and to the merchant', async () => {
    const { order: made } = await placed([{ ...unit(noodles, 'pcs'), quantity: '1' }]);
    expect(made.code).toMatch(/^BK-[A-HJ-KM-NP-Z2-9]{6}$/);
    const merchant = (await h.request('GET', `${M(A.storeId)}/orders/${made.id}`, A.cookie)).json();
    expect(merchant.code).toBe(made.code);
  });

  it('opens the link of the order for the code and the number that ordered, in any case and spacing', async () => {
    const payload = body([{ ...unit(noodles, 'pcs'), quantity: '2' }]);
    const created = (await order(payload)).json();
    const found = await lookup({ code: ` ${created.order.code.toLowerCase()} `, phone: payload.buyerPhone });
    expect(found.statusCode, found.body).toBe(200);
    expect(found.json()).toEqual({ orderId: created.order.id, trackingToken: created.trackingToken });
    // The answer is the same link the buyer got on WhatsApp, so it opens the order.
    expect((await view(found.json().orderId, found.json().trackingToken)).statusCode).toBe(200);
  });

  it('says the same for a wrong code, a wrong number and an order that is not there: nothing to tell them apart', async () => {
    const payload = body([{ ...unit(noodles, 'pcs'), quantity: '1' }]);
    const { order: made } = (await order(payload)).json();
    const answers = [
      await lookup({ code: made.code, phone: nextPhone() }),
      await lookup({ code: 'BK-AAAAAA', phone: payload.buyerPhone }),
      await lookup({ code: 'x', phone: payload.buyerPhone }),
    ];
    expect(answers.map((a) => a.statusCode)).toEqual([404, 404, 400]);
    expect(answers[0]!.json().error.code).toBe('pesanan_tidak_ditemukan');
    expect(answers[0]!.json()).toEqual(answers[1]!.json());
    expect(JSON.stringify(answers[0]!.json())).not.toContain(made.code);
  });

  it('does not find a sale at the stall', async () => {
    const [sale] = await h.t.owner.db.insert(h.s.orders).values({
      storeId: A.storeId, buyerName: 'Pembeli di lapak', buyerPhone: '-', source: 'kasir', status: 'selesai', estimatedTotal: 1000, finalTotal: 1000,
      trackingTokenHash: crypto.randomUUID(),
    }).returning();
    expect((await lookup({ code: sale!.code, phone: '+6281200000000' })).statusCode).toBe(404);
  });

  it('stops after too many wrong tries for one number, and the right code after that is not answered either until later', async () => {
    const payload = body([{ ...unit(noodles, 'pcs'), quantity: '1' }]);
    const { order: made } = (await order(payload)).json();
    const target = { code: 'BK-ZZZZZZ', phone: payload.buyerPhone };
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await lookup(target)).statusCode);
    expect(statuses.slice(0, 10).every((code) => code === 404)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
    const blocked = await lookup({ code: made.code, phone: payload.buyerPhone });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('terlalu_sering');
  });

  it('a right answer does not use up the tries', async () => {
    const payload = body([{ ...unit(noodles, 'pcs'), quantity: '1' }]);
    const { order: made } = (await order(payload)).json();
    for (let i = 0; i < 15; i++) expect((await lookup({ code: made.code, phone: payload.buyerPhone })).statusCode).toBe(200);
  });
});

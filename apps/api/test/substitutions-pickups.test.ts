/** C14: the buyer answers substitutes. C15 + T22: pickup by code: payment, cash book, stock, cost, status. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
type Product = { id: string; units: { id: string }[] };
let noodles: Product, shallot: Product, garlic: Product;
const line = (p: Product, quantity: string, extra: object = {}) => ({ productId: p.id, unitId: p.units[0]!.id, quantity, ...extra });

let ip = 0, phone = 0;
async function place(items: object[]) {
  const response = await h.app.inject({
    method: 'POST', url: '/v1/stores/lapak-ambil/orders', remoteAddress: `10.3.0.${++ip}`,
    payload: { buyerName: 'Rina', buyerPhone: `+62812902${String(phone++).padStart(5, '0')}`, items },
    headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
  });
  expect(response.statusCode, response.body).toBe(201);
  const body = response.json();
  await h.confirmNumber(body.order.id);
  return { id: body.order.id as string, token: body.trackingToken as string, items: body.order.items as { id: string; productId: string }[] };
}
type Order = Awaited<ReturnType<typeof place>>;
const act = (order: Order, path: string, body?: object) => h.request('POST', `${M(A.storeId)}/orders/${order.id}/${path}`, A.cookie, body);
const buyerView = async (order: Order) =>
  (await h.app.inject({ method: 'GET', url: `/v1/orders/${order.id}`, headers: { 'x-order-token': order.token } })).json();
const answer = (order: Order, answers: object[], token = order.token) => h.app.inject({
  method: 'POST', url: `/v1/orders/${order.id}/substitutions`, payload: { answers }, headers: { origin: WEB, 'x-order-token': token },
});
const pickup = (code: string, paymentChannel = 'tunai', cookie = A.cookie) =>
  h.request('POST', `${M(A.storeId)}/pickups`, cookie, { code, paymentChannel });
const refused = (response: { statusCode: number; json: () => { error: { code: string } } }, status: number, code: string) =>
  expect([response.statusCode, response.json().error.code]).toEqual([status, code]);

const cashOf = (order: Order) => h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, order.id));
const paymentsOf = (order: Order) => h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, order.id));
const balance = async (p: Product) =>
  (await h.t.owner.db.select().from(h.s.productStock).where(eq(h.s.productStock.productId, p.id)))[0]!;

async function waiting(items: object[]) {
  const order = await place(items);
  expect((await act(order, 'accept')).statusCode).toBe(200);
  await act(order, 'status', { status: 'disiapkan' });
  expect((await act(order, 'status', { status: 'siap_diambil' })).statusCode).toBe(200);
  return { ...order, code: (await buyerView(order)).pickupCode as string };
}
const wrongCode = async (...taken: string[]) => ['0000', '1111', '2222', '3333'].find((c) => !taken.includes(c))!;

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-ambil');
  const create = async (payload: object) => {
    const response = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, payload);
    expect(response.statusCode, response.body).toBe(201);
    return response.json() as Product;
  };
  noodles = await create({ name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500 });
  // 100 pieces that cost Rp250.000 in all, so one piece costs Rp2.500.
  await h.t.owner.db.insert(h.s.stockMovements)
    .values({ storeId: A.storeId, productId: noodles.id, kind: 'masuk', quantity: '100', value: 250000 });
  shallot = await create({ name: 'Bawang merah', kind: 'timbang', unit: 'kg', price: 40000 });
  garlic = await create({ name: 'Bawang putih', kind: 'timbang', unit: 'kg', price: 38000 });
}, 60_000);
afterAll(() => h?.close());

describe('answering a substitute', () => {
  async function offered() {
    const order = await place([line(shallot, '1', { allowSubstitute: true }), line(noodles, '1')]);
    const item = (p: Product) => order.items.find((i) => i.productId === p.id)!.id;
    const response = await act(order, 'confirm-price', { items: [
      { itemId: item(shallot), status: 'diganti', productId: garlic.id, unitId: garlic.units[0]!.id, finalQuantity: '0.5' },
      { itemId: item(noodles), status: 'tersedia', finalQuantity: '1' },
    ] });
    expect(response.statusCode, response.body).toBe(200);
    const substitute = response.json().items.find((i: { approval: string | null }) => i.approval === 'menunggu').id as string;
    return { order, substitute, original: item(noodles) };
  }

  it('approving moves the order on and tells the merchant', async () => {
    const { order, substitute } = await offered();
    h.sent.length = 0;
    const response = await answer(order, [{ itemId: substitute, approve: true }]);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ status: 'bayar_saat_ambil', finalTotal: 22500 });
    const [store] = await h.t.owner.db.select().from(h.s.stores).where(eq(h.s.stores.id, A.storeId));
    expect(h.sent).toEqual([{ to: store!.phone, text: expect.stringContaining('Rp22.500') }]);
    // A repeat after a lost answer is fine; changing the mind is not.
    expect((await answer(order, [{ itemId: substitute, approve: true }])).statusCode).toBe(200);
    expect(h.sent).toHaveLength(1);
    refused(await answer(order, [{ itemId: substitute, approve: false }]), 409, 'sudah_dijawab');
  });

  it('rejecting leaves the rest of the order', async () => {
    const { order, substitute } = await offered();
    const response = await answer(order, [{ itemId: substitute, approve: false }]);
    expect(response.json()).toMatchObject({ status: 'bayar_saat_ambil', finalTotal: 3500 });
  });

  it('only the order’s own link may answer, and only about its offers', async () => {
    const { order, substitute, original } = await offered();
    refused(await answer(order, [{ itemId: substitute, approve: true }], 'token-orang-lain'), 404, 'pesanan_tidak_ditemukan');
    refused(await answer(order, [{ itemId: original, approve: true }]), 404, 'tawaran_tidak_ditemukan');
    expect((await buyerView(order)).status).toBe('konfirmasi_harga');
  });
});

describe('pickup by code', () => {
  it('books payment, cash, stock, cost and status together', async () => {
    const before = await balance(noodles);
    const order = await waiting([line(noodles, '4')]);
    const response = await pickup(order.code);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ id: order.id, status: 'selesai', finalTotal: 14000 });
    expect(await paymentsOf(order)).toMatchObject([{ channel: 'tunai', status: 'lunas', amount: 14000 }]);
    expect(await cashOf(order)).toMatchObject([{
      direction: 'masuk', source: 'pesanan', channel: 'tunai', amount: 14000, date: '2026-12-07', recordedBy: A.owner.id,
    }]);
    const after = await balance(noodles);
    expect(Number(after.onHand)).toBe(Number(before.onHand) - 4);
    expect(after.value).toBe(before.value - 10000);
    const [item] = await h.t.owner.db.select().from(h.s.orderItems).where(eq(h.s.orderItems.orderId, order.id));
    expect(await h.t.owner.db.select().from(h.s.orderItemCosts).where(eq(h.s.orderItemCosts.orderItemId, item!.id)))
      .toMatchObject([{ cost: 10000 }]);
    expect(await h.t.owner.db.select().from(h.s.stockMovements).where(eq(h.s.stockMovements.orderItemId, item!.id)))
      .toMatchObject([{ kind: 'keluar', quantity: '-4.000', value: -10000 }]);
  });

  it('thanks the buyer once over WhatsApp, however often the code is sent', async () => {
    const order = await waiting([line(noodles, '2')]);
    h.sent.length = 0;
    expect((await pickup(order.code)).statusCode).toBe(200);
    expect((await pickup(order.code)).statusCode).toBe(200);
    expect(h.sent).toEqual([{
      to: expect.stringMatching(/^\+62812902/), storeId: A.storeId, orderId: order.id,
      text: expect.stringMatching(/Terima kasih sudah berbelanja[\s\S]*Rp7\.000/),
    }]);
  });

  it('the same code sent again, even at once, books nothing twice', async () => {
    const before = await balance(noodles);
    const order = await waiting([line(noodles, '2')]);
    const answers = await Promise.all([pickup(order.code), pickup(order.code, 'qris_di_lapak')]);
    expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
    expect((await pickup(order.code)).json()).toMatchObject({ id: order.id, status: 'selesai' });
    expect(await cashOf(order)).toHaveLength(1);
    expect(await paymentsOf(order)).toHaveLength(1);
    expect(Number((await balance(noodles)).onHand)).toBe(Number(before.onHand) - 2);
  });

  it('a failure in the middle leaves nothing behind', async () => {
    const order = await waiting([line(noodles, '1')]);
    const before = await balance(noodles);
    // The cash book already holds a row for this order, so booking it again fails after the payment insert.
    await h.t.owner.db.insert(h.s.cashEntries).values({
      storeId: A.storeId, direction: 'masuk', amount: 1, source: 'pesanan', orderId: order.id, date: '2026-12-07',
    });
    expect((await pickup(order.code)).statusCode).toBe(500);
    expect(await paymentsOf(order)).toHaveLength(0);
    expect((await balance(noodles)).onHand).toBe(before.onHand);
    expect((await buyerView(order)).status).toBe('siap_diambil');
    await act(order, 'cancel', { reason: 'Bersihkan uji' });
  });

  it.each([
    ['after the cash book, at the stock movement', 'insert', 'stok_mutasi'],
    ['after the stock, at the status change', 'update', 'pesanan'],
  ])('an error %s leaves no rows and no new status', async (_where, event, table) => {
    const order = await waiting([line(noodles, '1')]);
    const before = await balance(noodles);
    const [item] = await h.t.owner.db.select().from(h.s.orderItems).where(eq(h.s.orderItems.orderId, order.id));
    await h.t.owner.db.execute(sql`create function galat_uji() returns trigger language plpgsql
      as $$ begin raise exception 'galat uji'; end $$`);
    await h.t.owner.db.execute(sql.raw(
      `create trigger galat_uji before ${event} on ${table} for each row execute function galat_uji()`));
    try {
      expect((await pickup(order.code)).statusCode).toBe(500);
    } finally {
      await h.t.owner.db.execute(sql.raw(`drop trigger galat_uji on ${table}`));
      await h.t.owner.db.execute(sql`drop function galat_uji()`);
    }
    expect(await paymentsOf(order)).toHaveLength(0);
    expect(await cashOf(order)).toHaveLength(0);
    expect(await balance(noodles)).toEqual(before);
    expect(await h.t.owner.db.select().from(h.s.stockMovements).where(eq(h.s.stockMovements.orderItemId, item!.id))).toHaveLength(0);
    expect(await h.t.owner.db.select().from(h.s.orderItemCosts).where(eq(h.s.orderItemCosts.orderItemId, item!.id))).toHaveLength(0);
    expect((await buyerView(order)).status).toBe('siap_diambil');
    // Nothing is stuck: the same code works once the fault is gone.
    expect((await pickup(order.code)).statusCode).toBe(200);
  });

  it('locks the store’s code entry after five wrong codes in a row', async () => {
    const order = await waiting([line(noodles, '1')]);
    const wrong = await wrongCode(order.code);
    for (let i = 0; i < 5; i++) refused(await pickup(wrong), 404, 'kode_salah');
    refused(await pickup(order.code), 429, 'kode_terkunci');
    expect(await cashOf(order)).toHaveLength(0);
  });

  it('needs the permission to process orders', async () => {
    const buyer = await h.member(A.storeId, 'pembeli');
    expect((await pickup('1234', 'tunai', buyer.cookie)).statusCode).toBe(404);
  });
});

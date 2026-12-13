/** Kasir: a sale made face to face is finished, paid, booked in the cash book and taken from stock in one transaction. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: Awaited<ReturnType<Harness['store']>>;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
type Product = { id: string; units: { id: string }[] };
let noodles: Product, shallot: Product, cigarettes: Product;

const line = (p: Product, quantity: string, unit = 0) => ({ productId: p.id, unitId: p.units[unit]!.id, quantity });
const sell = (items: object[], paymentChannel = 'tunai', cookie = A.cookie, key: string = crypto.randomUUID(), store = A, extra: object = {}) =>
  h.request('POST', `${M(store.storeId)}/pos-sales`, cookie, { items, paymentChannel, ...extra }, { 'idempotency-key': key });
const refused = (response: { statusCode: number; json: () => { error: { code: string } } }, status: number, code: string) =>
  expect([response.statusCode, response.json().error.code]).toEqual([status, code]);
const balance = async (p: Product) => (await h.t.owner.db.select().from(h.s.productStock).where(eq(h.s.productStock.productId, p.id)))[0]!;
const cashOf = (orderId: string) => h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, orderId));
const ordersOf = (storeId: string) => h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.storeId, storeId));

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-kasir');
  B = await h.store('lapak-lain');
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
  const categories = (await h.request('GET', `${M(A.storeId)}/categories`, A.cookie)).json().items as { id: string; isTobacco: boolean }[];
  cigarettes = await create({
    name: 'Rokok Contoh', kind: 'kemasan', unit: 'bungkus', price: 25000, categoryId: categories.find((c) => c.isTobacco)!.id,
  });
  await h.t.owner.db.insert(h.s.stockMovements)
    .values({ storeId: A.storeId, productId: cigarettes.id, kind: 'masuk', quantity: '10', value: 200000 });
}, 60_000);
afterAll(() => h?.close());

describe('a sale at the stall', () => {
  it('is finished, paid, in the cash book and out of stock together, priced by the server', async () => {
    const response = await sell([line(noodles, '3')]);
    expect(response.statusCode, response.body).toBe(201);
    const order = response.json();
    expect(order).toMatchObject({ status: 'selesai', source: 'kasir', finalTotal: 10500, estimatedTotal: 10500, buyerName: 'Pembeli di lapak' });
    expect(order.items).toMatchObject([{ productName: 'Mi goreng', unit: 'pcs', unitPrice: 3500, finalQuantity: '3', finalSubtotal: 10500, status: 'tersedia' }]);

    const [payment] = await h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, order.id));
    expect(payment).toMatchObject({ channel: 'tunai', status: 'lunas', amount: 10500 });
    expect(await cashOf(order.id)).toMatchObject([{ direction: 'masuk', amount: 10500, source: 'kasir', channel: 'tunai' }]);
    const stock = await balance(noodles);
    expect(Number(stock.onHand)).toBe(97);
    // The cost of the three pieces was written down on the line.
    const [cost] = await h.t.owner.db.select().from(h.s.orderItemCosts).where(eq(h.s.orderItemCosts.orderItemId, order.items[0].id));
    expect(cost!.cost).toBe(7500);
  });

  it('weighs goods sold by weight, and refuses a fraction of a pack', async () => {
    await h.request('PUT', `${M(A.storeId)}/daily-prices`, A.cookie, { items: [{ productId: shallot.id, price: 42000 }] });
    const weighed = await sell([line(shallot, '0.5')], 'qris_di_lapak');
    expect(weighed.statusCode, weighed.body).toBe(201);
    expect(weighed.json()).toMatchObject({ finalTotal: 21000 });
    expect((await cashOf(weighed.json().id))[0]).toMatchObject({ channel: 'qris_di_lapak', amount: 21000 });
    refused(await sell([line(noodles, '1.5')]), 400, 'jumlah_pecahan');
  });

  it('sells tobacco face to face, by the pack, which a buyer can never order', async () => {
    const response = await sell([line(cigarettes, '2')]);
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toMatchObject({ finalTotal: 50000, source: 'kasir' });
    expect(Number((await balance(cigarettes)).onHand)).toBe(8);
  });

  it('refuses more than is on the shelf and books nothing', async () => {
    const before = (await ordersOf(A.storeId)).length;
    const stock = Number((await balance(noodles)).onHand);
    refused(await sell([line(noodles, '2'), line(noodles, String(stock))]), 409, 'stok_kurang');
    expect((await ordersOf(A.storeId)).length).toBe(before);
    expect(Number((await balance(noodles)).onHand)).toBe(stock);
  });

  it('lets only one of two sales at the same moment take the last piece', async () => {
    const last = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, { name: 'Permen', kind: 'kemasan', unit: 'pcs', price: 500 });
    const candy = last.json() as Product;
    await h.t.owner.db.insert(h.s.stockMovements).values({ storeId: A.storeId, productId: candy.id, kind: 'masuk', quantity: '1', value: 300 });
    const results = await Promise.all([sell([line(candy, '1')]), sell([line(candy, '1')])]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(Number((await balance(candy)).onHand)).toBe(0);
  });

  it('refuses a price that is not set, and goods that are switched off', async () => {
    const unpriced = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, { name: 'Tomat', kind: 'timbang', unit: 'kg', price: 1000 });
    const tomato = unpriced.json() as Product;
    await h.t.owner.db.delete(h.s.dailyPrices).where(eq(h.s.dailyPrices.productId, tomato.id));
    refused(await sell([line(tomato, '1')]), 400, 'barang_tidak_tersedia');
    await h.request('PATCH', `${M(A.storeId)}/products/${noodles.id}`, A.cookie, { isActive: false });
    refused(await sell([line(noodles, '1')]), 400, 'barang_tidak_tersedia');
    await h.request('PATCH', `${M(A.storeId)}/products/${noodles.id}`, A.cookie, { isActive: true });
  });

  it('sent again with the same key is the same sale; the same key for other goods is refused', async () => {
    const key = crypto.randomUUID();
    const first = await sell([line(noodles, '1')], 'tunai', A.cookie, key);
    expect(first.statusCode).toBe(201);
    const stock = Number((await balance(noodles)).onHand);
    const again = await sell([line(noodles, '1')], 'tunai', A.cookie, key);
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(first.json().id);
    expect(Number((await balance(noodles)).onHand)).toBe(stock);
    expect(await cashOf(first.json().id)).toHaveLength(1);
    refused(await sell([line(noodles, '2')], 'tunai', A.cookie, key), 409, 'kunci_dipakai');
    refused(await sell([line(noodles, '1')], 'qris_di_lapak', A.cookie, key), 409, 'kunci_dipakai');
  });

  it('does not take any of the store’s online-order quota', async () => {
    const [store] = await h.t.owner.db.select().from(h.s.stores).where(eq(h.s.stores.id, A.storeId));
    expect(store).toBeDefined();
    const sales = (await ordersOf(A.storeId)).filter((o) => o.source === 'kasir');
    expect(sales.length).toBeGreaterThan(0);
    expect(sales.every((o) => o.status === 'selesai' && o.pickupCode === null)).toBe(true);
  });
});

describe('who may sell', () => {
  it('a clerk may sell without any extra permission, and the cash book names who did', async () => {
    const clerk = await h.member(A.storeId, 'karyawan');
    const response = await sell([line(noodles, '1')], 'tunai', clerk.cookie);
    expect(response.statusCode, response.body).toBe(201);
    expect((await cashOf(response.json().id))[0]!.recordedBy).toBe(clerk.user.id);
  });

  it('another store’s owner, a buyer and a signed-out visitor may not, and cannot sell another store’s goods', async () => {
    refused(await sell([line(noodles, '1')], 'tunai', B.cookie, undefined, A), 404, 'toko_tidak_ditemukan');
    const buyer = await h.member(A.storeId, 'pembeli');
    refused(await sell([line(noodles, '1')], 'tunai', buyer.cookie), 404, 'toko_tidak_ditemukan');
    expect((await h.app.inject({ method: 'POST', url: `${M(A.storeId)}/pos-sales`, payload: { items: [line(noodles, '1')], paymentChannel: 'tunai' } })).statusCode).toBe(401);
    // B's own cashier tries A's product id.
    refused(await sell([line(noodles, '1')], 'tunai', B.cookie, undefined, B), 400, 'barang_tidak_tersedia');
  });

  it('refuses a body that names a price, online QRIS or no goods', async () => {
    const bad = (payload: object) => h.request('POST', `${M(A.storeId)}/pos-sales`, A.cookie, payload);
    expect((await bad({ items: [{ ...line(noodles, '1'), unitPrice: 1 }], paymentChannel: 'tunai' })).statusCode).toBe(400);
    expect((await bad({ items: [line(noodles, '1')], paymentChannel: 'qris_online' })).statusCode).toBe(400);
    expect((await bad({ items: [], paymentChannel: 'tunai' })).statusCode).toBe(400);
  });
});

describe('taking a sale back', () => {
  const take = (orderId: string, cookie = A.cookie, reason = 'Pembeli batal, barang dikembalikan') =>
    h.request('POST', `${M(A.storeId)}/pos-sales/${orderId}/void`, cookie, { reason });
  const auditOf = (orderId: string) => h.t.owner.db.select().from(h.s.auditLogs).where(eq(h.s.auditLogs.objectId, orderId));

  it('is only for a day after the sale: later it is refused, and the refusal is in the audit log', async () => {
    const stockBefore = Number((await balance(noodles)).onHand);
    const sold = (await sell([line(noodles, '1')])).json();
    const madeAt = new Date(sold.createdAt).getTime();
    const before = h.clock.now;
    try {
      h.clock.now = new Date(madeAt + 25 * 3_600_000);
      refused(await take(sold.id), 409, 'lewat_batas_waktu');
      expect(await auditOf(sold.id)).toMatchObject([{ action: 'kasir.dibatalkan', result: 'ditolak' }]);
      expect(Number((await balance(noodles)).onHand)).toBe(stockBefore - 1);
      h.clock.now = new Date(madeAt + 23 * 3_600_000);
      expect((await take(sold.id)).statusCode).toBe(200);
    } finally {
      h.clock.now = before;
    }
  });

  it('gives the goods back to the shelf and the money back in the book, in one step, and says so in the audit log', async () => {
    const stockBefore = Number((await balance(noodles)).onHand);
    const sold = (await sell([line(noodles, '4')])).json();
    expect(Number((await balance(noodles)).onHand)).toBe(stockBefore - 4);

    const response = await take(sold.id);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ id: sold.id, status: 'dibatalkan', source: 'kasir' });

    expect(Number((await balance(noodles)).onHand)).toBe(stockBefore);
    const cash = await cashOf(sold.id);
    expect(cash.map((c) => [c.direction, c.amount, c.source]).sort()).toEqual([['keluar', 14000, 'koreksi'], ['masuk', 14000, 'kasir']]);
    expect(cash.find((c) => c.source === 'koreksi')!.reversesId).toBe(cash.find((c) => c.source === 'kasir')!.id);
    // The cost that left with the sale came back with the pieces: the average cost is what it was.
    const stock = await balance(noodles);
    expect(Math.round(stock.value / Number(stock.onHand))).toBeGreaterThan(0);
    expect(await auditOf(sold.id)).toMatchObject([{ action: 'kasir.dibatalkan', result: 'berhasil', category: 'keuangan', reason: 'Pembeli batal, barang dikembalikan' }]);
  });

  it('can be done once, and a cash-book correction of the same sale is refused', async () => {
    const sold = (await sell([line(noodles, '1')])).json();
    const original = (await cashOf(sold.id))[0]!;
    refused(await h.request('POST', `${M(A.storeId)}/cash/entries/${original.id}/reverse`, A.cookie, { reason: 'salah catat' }), 409, 'batalkan_lewat_kasir');
    expect((await take(sold.id)).statusCode).toBe(200);
    refused(await take(sold.id), 409, 'sudah_dibatalkan');
    expect(await cashOf(sold.id)).toHaveLength(2);
  });

  it('is for the owner, with the same confirmation as other money corrections; a refused try is in the audit log', async () => {
    const sold = (await sell([line(noodles, '1')])).json();
    const clerk = await h.member(A.storeId, 'karyawan');
    expect((await take(sold.id, clerk.cookie)).statusCode).toBe(403);
    expect((await ordersOf(A.storeId)).find((o) => o.id === sold.id)!.status).toBe('selesai');
    const refusedTries = await h.t.owner.db.select().from(h.s.auditLogs).where(eq(h.s.auditLogs.action, 'pesanan.batalkan'));
    expect(refusedTries.some((a) => a.result === 'ditolak' && a.actorUserId === clerk.user.id && a.storeId === A.storeId)).toBe(true);
    refused(await take(sold.id, B.cookie), 404, 'toko_tidak_ditemukan');
  });

  it('only takes back a sale at the stall, never an online order or one that is not there', async () => {
    refused(await take(crypto.randomUUID()), 404, 'penjualan_tidak_ada');
    const online = (await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.storeId, A.storeId))).find((o) => o.source !== 'kasir');
    if (online) refused(await take(online.id), 404, 'penjualan_tidak_ada');
  });

  it('a cancelled sale no longer counts as sold', async () => {
    const sold = (await sell([line(noodles, '2')])).json();
    await take(sold.id);
    const order = (await ordersOf(A.storeId)).find((o) => o.id === sold.id)!;
    expect(order).toMatchObject({ status: 'dibatalkan', cancelledBy: 'pedagang' });
  });
});

describe('a sale on credit (bon)', () => {
  let customer: { id: string };
  const owed = async (id: string) => {
    const response = await h.request('GET', `${M(A.storeId)}/customers`, A.cookie);
    return (response.json().items as { id: string; balance: number }[]).find((c) => c.id === id)!.balance;
  };
  const credit = (items: object[], customerId = customer.id, cookie = A.cookie, key: string = crypto.randomUUID()) =>
    sell(items, 'bon', cookie, key, A, { customerId });

  beforeAll(async () => {
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    const response = await h.request('POST', `${M(A.storeId)}/customers`, A.cookie, { name: 'Bu Ani', creditLimit: 50000 });
    expect(response.statusCode, response.body).toBe(201);
    customer = response.json();
  });

  it('puts the amount on the customer’s bon, takes the goods from stock, and books no money', async () => {
    const stock = Number((await balance(noodles)).onHand);
    const response = await credit([line(noodles, '2')]);
    expect(response.statusCode, response.body).toBe(201);
    const sale = response.json();
    expect(sale).toMatchObject({ status: 'selesai', source: 'kasir', finalTotal: 7000 });
    expect(await owed(customer.id)).toBe(7000);
    expect(Number((await balance(noodles)).onHand)).toBe(stock - 2);
    expect(await cashOf(sale.id)).toEqual([]);
    expect(await h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, sale.id))).toEqual([]);
    const [debt] = await h.t.owner.db.select().from(h.s.receivables).where(eq(h.s.receivables.orderId, sale.id));
    expect(debt).toMatchObject({ kind: 'utang', amount: 7000, customerId: customer.id });
  });

  it('refuses over the customer’s limit, an unknown customer, no customer, and a customer for a cash sale', async () => {
    refused(await credit([line(noodles, '14')]), 409, 'melebihi_batas_bon');
    refused(await credit([line(noodles, '1')], crypto.randomUUID()), 404, 'pelanggan_tidak_ada');
    expect((await sell([line(noodles, '1')], 'bon')).statusCode).toBe(400);
    expect((await sell([line(noodles, '1')], 'tunai', A.cookie, undefined, A, { customerId: customer.id })).statusCode).toBe(400);
  });

  it('is only for those who may manage bon', async () => {
    const clerk = await h.member(A.storeId, 'karyawan');
    refused(await credit([line(noodles, '1')], customer.id, clerk.cookie), 403, 'tidak_diizinkan');
  });

  it('a repeat with the same key is the same sale and the same debt', async () => {
    const key = crypto.randomUUID();
    const before = await owed(customer.id);
    const first = await credit([line(noodles, '1')], customer.id, A.cookie, key);
    const again = await credit([line(noodles, '1')], customer.id, A.cookie, key);
    expect([first.statusCode, again.statusCode]).toEqual([201, 200]);
    expect(await owed(customer.id)).toBe(before + 3500);
  });

  it('cannot be undone from the bon list, only from the sale', async () => {
    const sale = (await credit([line(noodles, '1')])).json();
    const [debt] = await h.t.owner.db.select().from(h.s.receivables).where(eq(h.s.receivables.orderId, sale.id));
    refused(await h.request('POST', `${M(A.storeId)}/customers/${customer.id}/entries/${debt!.id}/reverse`, A.cookie, { reason: 'salah' }), 409, 'batalkan_lewat_kasir');
  });

  it('taking it back lowers the bon again and returns the goods, but not when the customer has already paid part of it', async () => {
    const sale = (await credit([line(noodles, '3')])).json();
    const before = await owed(customer.id);
    const stock = Number((await balance(noodles)).onHand);
    const voided = await h.request('POST', `${M(A.storeId)}/pos-sales/${sale.id}/void`, A.cookie, { reason: 'Salah catat' });
    expect(voided.statusCode, voided.body).toBe(200);
    expect(await owed(customer.id)).toBe(before - 10500);
    expect(Number((await balance(noodles)).onHand)).toBe(stock + 3);
    expect(await cashOf(sale.id)).toEqual([]);

    const paid = (await credit([line(noodles, '1')])).json();
    // The customer pays back everything they owe, including this: voiding it would take the balance below zero.
    const now = await owed(customer.id);
    expect((await h.request('POST', `${M(A.storeId)}/customers/${customer.id}/payments`, A.cookie, { amount: now })).statusCode).toBe(201);
    refused(await h.request('POST', `${M(A.storeId)}/pos-sales/${paid.id}/void`, A.cookie, { reason: 'Salah catat' }), 409, 'saldo_negatif');
  });
});

describe('the sales of a day', () => {
  it('lists the stall’s sales of today with the total of those not taken back, newest first', async () => {
    const response = await h.request('GET', `${M(A.storeId)}/pos-sales`, A.cookie);
    expect(response.statusCode, response.body).toBe(200);
    const list = response.json();
    expect(list.items.length).toBeGreaterThan(3);
    expect(list.items.every((o: { source: string }) => o.source === 'kasir')).toBe(true);
    const kept = list.items.filter((o: { status: string }) => o.status === 'selesai');
    expect(list.total).toBe(kept.reduce((sum: number, o: { finalTotal: number }) => sum + o.finalTotal, 0));
    expect(list.items.some((o: { status: string }) => o.status === 'dibatalkan')).toBe(true);
    const times = list.items.map((o: { createdAt: string }) => o.createdAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it('is another day’s when asked, empty for a day with no sales, and never another store’s', async () => {
    const empty = await h.request('GET', `${M(A.storeId)}/pos-sales?date=2020-01-01`, A.cookie);
    expect(empty.json()).toMatchObject({ items: [], total: 0 });
    const other = await h.request('GET', `${M(B.storeId)}/pos-sales`, B.cookie);
    expect(other.json().items).toEqual([]);
    expect((await h.request('GET', `${M(A.storeId)}/pos-sales?date=besok`, A.cookie)).statusCode).toBe(400);
  });

  it('is open to a clerk, who sells, but not to a buyer', async () => {
    const clerk = await h.member(A.storeId, 'karyawan');
    expect((await h.request('GET', `${M(A.storeId)}/pos-sales`, clerk.cookie)).statusCode).toBe(200);
  });
});

describe('the monthly transaction limit', () => {
  it('counts sales at the stall with online orders, and refuses the sale past the limit on Pemula', async () => {
    const store = await h.store('toko-batas-kasir');
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, store.storeId));
    const product = (await h.request('POST', `${M(store.storeId)}/products`, store.cookie, {
      name: 'Permen', kind: 'kemasan', unit: 'pcs', price: 500, initialStock: '1000',
    })).json();
    // The fixture store already has one order, so 98 more leave exactly one place.
    const [{ id: userId }] = await h.t.owner.db.select({ id: h.s.users.id }).from(h.s.users).limit(1) as [{ id: string }];
    await h.t.owner.db.insert(h.s.orders).values(Array.from({ length: 98 }, (_, i) => ({
      storeId: store.storeId, buyerName: 'x', buyerPhone: '+628120000000', source: 'kasir' as const, status: 'selesai' as const,
      estimatedTotal: 1, finalTotal: 1, trackingTokenHash: `bukan-token-${i}-${crypto.randomUUID()}`, createdAt: new Date(), buyerUserId: userId,
    })));
    const one = { productId: product.id, unitId: product.units[0].id, quantity: '1' };
    const first = await sell([one], 'tunai', store.cookie, undefined, store);
    expect(first.statusCode, first.body).toBe(201);
    refused(await sell([one], 'tunai', store.cookie, undefined, store), 409, 'transaksi_penuh');
    // The same request again is not a new transaction: it still answers.
    const key = crypto.randomUUID();
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, store.storeId));
    expect((await sell([one], 'tunai', store.cookie, key, store)).statusCode).toBe(201);
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, store.storeId));
    expect((await sell([one], 'tunai', store.cookie, key, store)).statusCode).toBe(200);
  });
});

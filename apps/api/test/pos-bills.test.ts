/** Kasir open bills: a tab kept for a buyer who is still shopping. Goods leave stock at once; nothing is paid or booked until the bill is paid. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: Awaited<ReturnType<Harness['store']>>;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
type Product = { id: string; units: { id: string }[] };
let noodles: Product, rice: Product, cigarettes: Product;

const line = (p: Product, quantity: string) => ({ productId: p.id, unitId: p.units[0]!.id, quantity });
const open = (items: object[], buyerName = 'Bu Sari', key: string = crypto.randomUUID(), store = A, cookie = store.cookie) =>
  h.request('POST', `${M(store.storeId)}/pos-bills`, cookie, { buyerName, items }, { 'idempotency-key': key });
const add = (orderId: string, items: object[], key: string = crypto.randomUUID(), store = A, cookie = store.cookie) =>
  h.request('POST', `${M(store.storeId)}/pos-bills/${orderId}/items`, cookie, { items }, { 'idempotency-key': key });
const list = (store = A, cookie = store.cookie) => h.request('GET', `${M(store.storeId)}/pos-bills`, cookie);
const refused = (response: { statusCode: number; json: () => { error: { code: string } } }, status: number, code: string) =>
  expect([response.statusCode, response.json().error.code]).toEqual([status, code]);
const onHand = async (p: Product) => Number((await h.t.owner.db.select().from(h.s.productStock).where(eq(h.s.productStock.productId, p.id)))[0]!.onHand);
const itemsOf = (orderId: string) => h.t.owner.db.select().from(h.s.orderItems).where(eq(h.s.orderItems.orderId, orderId));
const stock = (storeId: string, productId: string, quantity: string, value: number) =>
  h.t.owner.db.insert(h.s.stockMovements).values({ storeId, productId, kind: 'masuk', quantity, value });

async function create(store: typeof A, payload: object) {
  const response = await h.request('POST', `${M(store.storeId)}/products`, store.cookie, payload);
  expect(response.statusCode, response.body).toBe(201);
  return response.json() as Product;
}
/** Closes every open bill of a store so a test starts from an empty list. */
const clear = (storeId: string) => h.t.owner.db.update(h.s.orders).set({ status: 'dibatalkan' })
  .where(eq(h.s.orders.storeId, storeId));

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-bill');
  B = await h.store('lapak-bill-lain');
  noodles = await create(A, { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500 });
  await stock(A.storeId, noodles.id, '100', 250000);
  rice = await create(A, { name: 'Beras', kind: 'kemasan', unit: 'kg', price: 14000 });
  await stock(A.storeId, rice.id, '100', 1000000);
  const categories = (await h.request('GET', `${M(A.storeId)}/categories`, A.cookie)).json().items as { id: string; isTobacco: boolean }[];
  cigarettes = await create(A, { name: 'Rokok Contoh', kind: 'kemasan', unit: 'bungkus', price: 25000, categoryId: categories.find((c) => c.isTobacco)!.id });
  await stock(A.storeId, cigarettes.id, '10', 200000);
}, 60_000);
afterAll(() => h?.close());

describe('opening a bill', () => {
  it('is open, not paid: the goods leave stock, nothing goes in the cash book, and the buyer’s name is kept', async () => {
    const before = await onHand(noodles);
    const response = await open([line(noodles, '3'), line(rice, '2')]);
    expect(response.statusCode, response.body).toBe(201);
    const bill = response.json();
    expect(bill).toMatchObject({ status: 'bill_terbuka', source: 'kasir', buyerName: 'Bu Sari', finalTotal: 38500, estimatedTotal: 38500 });
    expect(bill.items).toHaveLength(2);
    expect(await onHand(noodles)).toBe(before - 3);
    expect(await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, bill.id))).toHaveLength(0);
    expect(await h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, bill.id))).toHaveLength(0);
    await clear(A.storeId);
  });

  it('sent again with the same key is the same bill; the same key for other goods is refused', async () => {
    const key = crypto.randomUUID();
    const first = await open([line(noodles, '1')], 'Pak Budi', key);
    expect(first.statusCode).toBe(201);
    const after = await onHand(noodles);
    const again = await open([line(noodles, '1')], 'Pak Budi', key);
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(first.json().id);
    expect(await onHand(noodles)).toBe(after);
    expect(await itemsOf(first.json().id)).toHaveLength(1);
    refused(await open([line(noodles, '2')], 'Pak Budi', key), 409, 'kunci_dipakai');
    await clear(A.storeId);
  });

  it('replayed after goods were added is still the same bill, and a different name or goods under the key is refused', async () => {
    const key = crypto.randomUUID();
    const first = await open([line(noodles, '1')], 'Bu Tini', key);
    expect(first.statusCode).toBe(201);
    expect((await add(first.json().id, [line(rice, '1')])).statusCode).toBe(200);
    const after = await onHand(noodles);
    const again = await open([line(noodles, '1')], 'Bu Tini', key);
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json().id).toBe(first.json().id);
    expect(again.json().items).toHaveLength(2);
    expect(await onHand(noodles)).toBe(after);
    refused(await open([line(noodles, '1')], 'Bu Lain', key), 409, 'kunci_dipakai');
    refused(await open([line(noodles, '2')], 'Bu Tini', key), 409, 'kunci_dipakai');
    await clear(A.storeId);
  });

  it('refuses the sixth open bill, and another store’s bills do not count', async () => {
    for (let i = 0; i < 5; i++) expect((await open([line(noodles, '1')], `Pembeli ${i}`)).statusCode).toBe(201);
    const full = await open([line(noodles, '1')], 'Pembeli 6');
    refused(full, 429, 'bill_penuh');
    expect(full.json().error.message).toBe('Bill terbuka sudah 5. Bayar atau batalkan salah satu dulu.');
    const other = await create(B, { name: 'Permen', kind: 'kemasan', unit: 'pcs', price: 500 });
    await stock(B.storeId, other.id, '10', 3000);
    expect((await open([line(other, '1')], 'Pembeli B', crypto.randomUUID(), B)).statusCode).toBe(201);
    expect((await list()).json().items).toHaveLength(5);
    await clear(A.storeId);
    await clear(B.storeId);
  });

  it('lets only five of many bills opened at once through', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => open([line(noodles, '1')], `Serentak ${i}`)));
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 201, 201, 201, 201, 429, 429, 429]);
    await clear(A.storeId);
  });

  it('takes tobacco, since the buyer is standing there', async () => {
    const response = await open([line(cigarettes, '2')]);
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json().finalTotal).toBe(50000);
    await clear(A.storeId);
  });

  it('refuses more than is on the shelf and writes nothing', async () => {
    const before = await onHand(noodles);
    refused(await open([line(noodles, '1'), line(noodles, '1000')]), 409, 'stok_kurang');
    expect(await onHand(noodles)).toBe(before);
    expect((await list()).json().items).toHaveLength(0);
  });

  it('is refused on Pemula once the month’s transactions are full, but adding goods to a bill already open is not', async () => {
    const store = await h.store('toko-batas-bill');
    const product = await create(store, { name: 'Permen', kind: 'kemasan', unit: 'pcs', price: 500, initialStock: '1000' });
    const one = line(product, '1');
    const bill = await open([one], 'Bu Ani', crypto.randomUUID(), store);
    expect(bill.statusCode, bill.body).toBe(201);
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, store.storeId));
    const [{ id: userId }] = await h.t.owner.db.select({ id: h.s.users.id }).from(h.s.users).limit(1) as [{ id: string }];
    await h.t.owner.db.insert(h.s.orders).values(Array.from({ length: 99 }, (_, i) => ({
      storeId: store.storeId, buyerName: 'x', buyerPhone: '+628120000000', source: 'kasir' as const, status: 'selesai' as const,
      estimatedTotal: 1, finalTotal: 1, trackingTokenHash: `bukan-token-${i}-${crypto.randomUUID()}`, createdAt: new Date(), buyerUserId: userId,
    })));
    refused(await open([one], 'Bu Ina', crypto.randomUUID(), store), 409, 'transaksi_penuh');
    expect((await add(bill.json().id, [one], crypto.randomUUID(), store)).statusCode).toBe(200);
  });
});

describe('adding goods to a bill', () => {
  it('freezes each line’s price: a later price change does not touch what is already on the bill', async () => {
    const bill = (await open([line(noodles, '2')])).json();
    await h.t.owner.db.update(h.s.productUnits).set({ price: 5000 }).where(eq(h.s.productUnits.id, noodles.units[0]!.id));
    const added = await add(bill.id, [line(noodles, '1')]);
    expect(added.statusCode, added.body).toBe(200);
    expect(added.json().finalTotal).toBe(7000 + 5000);
    expect(added.json().items.map((i: { unitPrice: number }) => i.unitPrice).sort()).toEqual([3500, 5000]);
    await h.t.owner.db.update(h.s.productUnits).set({ price: 3500 }).where(eq(h.s.productUnits.id, noodles.units[0]!.id));
    await clear(A.storeId);
  });

  it('sent again with the same key writes nothing more', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    const key = crypto.randomUUID();
    const first = await add(bill.id, [line(noodles, '2')], key);
    expect(first.statusCode).toBe(200);
    const stockAfter = await onHand(noodles);
    const again = await add(bill.id, [line(noodles, '2')], key);
    expect(again.statusCode).toBe(200);
    expect(again.json().items).toHaveLength(2);
    expect(await onHand(noodles)).toBe(stockAfter);
    expect(await itemsOf(bill.id)).toHaveLength(2);
    expect(again.json().finalTotal).toBe(10500);
    await clear(A.storeId);
  });

  it('two identical adds at the same moment write one line and take stock once', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    const key = crypto.randomUUID();
    const before = await onHand(noodles);
    const results = await Promise.all([add(bill.id, [line(noodles, '2')], key), add(bill.id, [line(noodles, '2')], key)]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await itemsOf(bill.id)).toHaveLength(2);
    expect(await onHand(noodles)).toBe(before - 2);
    await clear(A.storeId);
  });

  it('refuses goods past the shelf with nothing written', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    const before = await onHand(noodles);
    refused(await add(bill.id, [line(noodles, '1000')]), 409, 'stok_kurang');
    expect(await itemsOf(bill.id)).toHaveLength(1);
    expect(await onHand(noodles)).toBe(before);
    await clear(A.storeId);
  });

  it('lets only one of two adds at the same moment take the last piece', async () => {
    const last = await create(A, { name: 'Permen satu', kind: 'kemasan', unit: 'pcs', price: 500 });
    await stock(A.storeId, last.id, '1', 300);
    const one = (await open([line(noodles, '1')], 'Satu')).json();
    const two = (await open([line(noodles, '1')], 'Dua')).json();
    const results = await Promise.all([add(one.id, [line(last, '1')]), add(two.id, [line(last, '1')])]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await onHand(last)).toBe(0);
    await clear(A.storeId);
  });

  it('refuses a bill that is closed, one that is not a Kasir bill, and one that is not there', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    await h.t.owner.db.update(h.s.orders).set({ status: 'dibatalkan' }).where(eq(h.s.orders.id, bill.id));
    refused(await add(bill.id, [line(noodles, '1')]), 409, 'bill_sudah_ditutup');
    refused(await add(crypto.randomUUID(), [line(noodles, '1')]), 404, 'bill_tidak_ada');
    const [online] = await h.t.owner.db.insert(h.s.orders).values({
      storeId: A.storeId, buyerName: 'x', buyerPhone: '+628120000000', source: 'web', status: 'baru',
      estimatedTotal: 1, trackingTokenHash: `bukan-token-${crypto.randomUUID()}`,
    }).returning();
    refused(await add(online!.id, [line(noodles, '1')]), 404, 'bill_tidak_ada');
  });
});

describe('the list of open bills', () => {
  it('holds only open bills, oldest first, with the limit', async () => {
    await clear(A.storeId);
    const first = (await open([line(noodles, '1')], 'Pertama')).json();
    const second = (await open([line(noodles, '1')], 'Kedua')).json();
    await h.t.owner.db.update(h.s.orders).set({ createdAt: new Date('2020-01-01T00:00:00Z') }).where(eq(h.s.orders.id, second.id));
    const done = (await open([line(noodles, '1')], 'Selesai')).json();
    await h.t.owner.db.update(h.s.orders).set({ status: 'selesai' }).where(eq(h.s.orders.id, done.id));
    const response = await list();
    expect(response.statusCode).toBe(200);
    expect(response.json().max).toBe(5);
    expect(response.json().items.map((o: { id: string }) => o.id)).toEqual([second.id, first.id]);
    await clear(A.storeId);
  });
});

describe('who may use bills', () => {
  it('a clerk may (it is a staff default, not a grant), and another store’s owner, a buyer or a stranger may not', async () => {
    const clerk = await h.member(A.storeId, 'karyawan');
    const bill = await open([line(noodles, '1')], 'Bu Sari', crypto.randomUUID(), A, clerk.cookie);
    expect(bill.statusCode, bill.body).toBe(201);
    expect((await list(A, clerk.cookie)).statusCode).toBe(200);

    // B's owner is not a member of A.
    refused(await open([line(noodles, '1')], 'Bu Sari', crypto.randomUUID(), A, B.cookie), 404, 'toko_tidak_ditemukan');
    expect((await list(A, B.cookie)).statusCode).toBe(404);
    refused(await add(bill.json().id, [line(noodles, '1')], crypto.randomUUID(), B), 404, 'bill_tidak_ada');
    expect((await list(B)).json().items).toHaveLength(0);

    const buyer = await h.member(A.storeId, 'pembeli');
    expect((await list(A, buyer.cookie)).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'GET', url: `${M(A.storeId)}/pos-bills` })).statusCode).toBe(401);
    await clear(A.storeId);
  });
});

const cancelLine = (orderId: string, itemId: string, store = A, cookie = store.cookie) =>
  h.request('POST', `${M(store.storeId)}/pos-bills/${orderId}/items/${itemId}/cancel`, cookie, {});
const cancelBill = (orderId: string, body: object = { reason: 'Pembeli tidak jadi' }, store = A, cookie = store.cookie) =>
  h.request('POST', `${M(store.storeId)}/pos-bills/${orderId}/cancel`, cookie, body);
const balance = async (p: Product) => (await h.t.owner.db.select().from(h.s.productStock).where(eq(h.s.productStock.productId, p.id)))[0]!;
const audits = (orderId: string) => h.t.owner.db.select().from(h.s.auditLogs).where(eq(h.s.auditLogs.objectId, orderId));

describe('cancelling one line', () => {
  it('returns the goods to stock at the cost they left with, lowers the total and keeps the row as cancelled', async () => {
    await clear(A.storeId);
    const before = await balance(noodles);
    const bill = (await open([line(noodles, '4'), line(rice, '1')])).json();
    const target = bill.items.find((i: { productId: string }) => i.productId === noodles.id);
    const response = await cancelLine(bill.id, target.id);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().finalTotal).toBe(14000);
    expect(response.json().status).toBe('bill_terbuka');
    const rows = await itemsOf(bill.id);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === target.id)).toMatchObject({ status: 'dibatalkan', finalSubtotal: 0 });
    expect(Number(rows.find((r) => r.id === target.id)!.finalQuantity)).toBe(0);
    const after = await balance(noodles);
    expect([Number(after.onHand), after.value]).toEqual([Number(before.onHand), before.value]);
    await clear(A.storeId);
  });

  it('refuses the same line twice, a line of another bill, and leaves a last line cancelled with the bill open at zero', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    const other = (await open([line(noodles, '1')], 'Lain')).json();
    const itemId = bill.items[0].id;
    const stockBefore = await onHand(noodles);
    const first = await cancelLine(bill.id, itemId);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ status: 'bill_terbuka', finalTotal: 0 });
    expect(await onHand(noodles)).toBe(stockBefore + 1);
    refused(await cancelLine(bill.id, itemId), 409, 'baris_sudah_dibatalkan');
    expect(await onHand(noodles)).toBe(stockBefore + 1);
    refused(await cancelLine(bill.id, other.items[0].id), 404, 'baris_tidak_ada');
    refused(await cancelLine(crypto.randomUUID(), itemId), 404, 'bill_tidak_ada');
    await clear(A.storeId);
  });

  it('is refused on a bill that is closed', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    await h.t.owner.db.update(h.s.orders).set({ status: 'selesai' }).where(eq(h.s.orders.id, bill.id));
    refused(await cancelLine(bill.id, bill.items[0].id), 409, 'bill_sudah_ditutup');
    await clear(A.storeId);
  });
});

describe('cancelling a whole bill', () => {
  it('returns every standing line to stock, closes the bill as cancelled and audits it', async () => {
    await clear(A.storeId);
    const noodlesBefore = await balance(noodles);
    const riceBefore = await balance(rice);
    const bill = (await open([line(noodles, '3'), line(rice, '2'), line(noodles, '1')])).json();
    await cancelLine(bill.id, bill.items.find((i: { requestedQuantity: string; productId: string }) => i.productId === noodles.id && Number(i.requestedQuantity) === 1).id);
    const response = await cancelBill(bill.id);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().status).toBe('dibatalkan');
    for (const [p, was] of [[noodles, noodlesBefore], [rice, riceBefore]] as const) {
      const now = await balance(p);
      expect([Number(now.onHand), now.value]).toEqual([Number(was.onHand), was.value]);
    }
    const [row] = await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, bill.id));
    expect(row).toMatchObject({ status: 'dibatalkan', cancelledBy: 'pedagang', cancelReason: 'Pembeli tidak jadi' });
    const [entry] = (await audits(bill.id)).filter((a) => a.action === 'kasir.bill_dibatalkan');
    expect(entry).toMatchObject({ result: 'berhasil', category: 'keuangan', objectType: 'pesanan', reason: 'Pembeli tidak jadi' });
    expect(entry!.detail).toMatchObject({ lines: 2, total: 38500 });
    expect(await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, bill.id))).toHaveLength(0);
  });

  it('needs a reason', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    expect((await cancelBill(bill.id, {})).statusCode).toBe(400);
    expect((await listBill()).some((b: { id: string }) => b.id === bill.id)).toBe(true);
    await clear(A.storeId);
  });

  it('is refused, and the refusal audited, on a bill already paid or cancelled', async () => {
    const paid = (await open([line(noodles, '1')])).json();
    await h.t.owner.db.update(h.s.orders).set({ status: 'selesai' }).where(eq(h.s.orders.id, paid.id));
    const stockBefore = await onHand(noodles);
    refused(await cancelBill(paid.id), 409, 'bill_sudah_ditutup');
    expect(await onHand(noodles)).toBe(stockBefore);
    expect((await audits(paid.id)).filter((a) => a.result === 'ditolak' && a.action === 'kasir.bill_dibatalkan')).toHaveLength(1);
    const gone = (await open([line(noodles, '1')])).json();
    expect((await cancelBill(gone.id)).statusCode).toBe(200);
    refused(await cancelBill(gone.id), 409, 'bill_sudah_ditutup');
    expect(await onHand(noodles)).toBe(stockBefore);
    await clear(A.storeId);
  });

  it('frees a slot of the five-bill limit and leaves stock as it was before the bills were opened', async () => {
    await clear(A.storeId);
    const before = await balance(noodles);
    const bills = [];
    for (let i = 0; i < 5; i++) bills.push((await open([line(noodles, '2')], `Pembeli ${i}`)).json());
    refused(await open([line(noodles, '2')], 'Keenam'), 429, 'bill_penuh');
    expect((await cancelBill(bills[0].id)).statusCode).toBe(200);
    const sixth = await open([line(noodles, '2')], 'Keenam');
    expect(sixth.statusCode, sixth.body).toBe(201);
    for (const b of [...bills.slice(1), sixth.json()]) expect((await cancelBill(b.id)).statusCode).toBe(200);
    const after = await balance(noodles);
    expect([Number(after.onHand), after.value]).toEqual([Number(before.onHand), before.value]);
    expect((await list()).json().items).toHaveLength(0);
  });
});

const pay = (orderId: string, body: object = { paymentChannel: 'tunai' }, key: string = crypto.randomUUID(), store = A, cookie = store.cookie) =>
  h.request('POST', `${M(store.storeId)}/pos-bills/${orderId}/pay`, cookie, body, { 'idempotency-key': key });
const voidSale = (orderId: string, store = A, cookie = store.cookie) =>
  h.request('POST', `${M(store.storeId)}/pos-sales/${orderId}/void`, cookie, { reason: 'Salah catat' });
const cashOf = (orderId: string) => h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, orderId));
const paymentsOf = (orderId: string) => h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, orderId));
const debtsOf = (orderId: string) => h.t.owner.db.select().from(h.s.receivables).where(eq(h.s.receivables.orderId, orderId));
const state = async (p: Product) => { const b = await balance(p); return [Number(b.onHand), b.value]; };

describe('paying a bill', () => {
  it('in cash closes the bill, books one payment and one cash entry on the day it is paid, and takes no more stock', async () => {
    await clear(A.storeId);
    const bill = (await open([line(noodles, '3'), line(rice, '2')])).json();
    const stockBefore = await state(noodles);
    const response = await pay(bill.id);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ id: bill.id, status: 'selesai', finalTotal: 38500 });
    expect(await state(noodles)).toEqual(stockBefore);
    const [row] = await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, bill.id));
    expect(row!.completedAt).not.toBeNull();
    expect(await paymentsOf(bill.id)).toMatchObject([{ channel: 'tunai', status: 'lunas', amount: 38500 }]);
    const [entry] = await cashOf(bill.id);
    expect(entry).toMatchObject({ direction: 'masuk', amount: 38500, source: 'kasir', channel: 'tunai', description: `Kasir #${row!.number}` });
    // The day it was paid, in the store's own time zone.
    const [{ timezone }] = await h.t.owner.db.select({ timezone: h.s.stores.timezone }).from(h.s.stores).where(eq(h.s.stores.id, A.storeId)) as [{ timezone: string }];
    expect(entry!.date).toBe(new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(row!.completedAt!));
    expect((await list()).json().items).toHaveLength(0);
  });

  it('by QRIS at the stall books the QRIS channel', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    const response = await pay(bill.id, { paymentChannel: 'qris_di_lapak' });
    expect(response.statusCode, response.body).toBe(200);
    expect(await paymentsOf(bill.id)).toMatchObject([{ channel: 'qris_di_lapak', amount: 3500 }]);
    expect(await cashOf(bill.id)).toMatchObject([{ channel: 'qris_di_lapak', amount: 3500 }]);
  });

  it('prices the bill as it stands: a cancelled line is not paid for', async () => {
    const bill = (await open([line(noodles, '2'), line(rice, '1')])).json();
    await cancelLine(bill.id, bill.items.find((i: { productId: string }) => i.productId === rice.id).id);
    const response = await pay(bill.id);
    expect(response.json().finalTotal).toBe(7000);
    expect(await paymentsOf(bill.id)).toMatchObject([{ amount: 7000 }]);
    expect(await cashOf(bill.id)).toMatchObject([{ amount: 7000 }]);
  });

  it('twice the same way is the first answer and one payment; another way is refused and writes nothing', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    const first = await pay(bill.id);
    const again = await pay(bill.id, { paymentChannel: 'tunai' });
    expect([first.statusCode, again.statusCode]).toEqual([200, 200]);
    expect(again.json().id).toBe(bill.id);
    refused(await pay(bill.id, { paymentChannel: 'qris_di_lapak' }), 409, 'kunci_dipakai');
    expect(await paymentsOf(bill.id)).toHaveLength(1);
    expect(await cashOf(bill.id)).toHaveLength(1);
  });

  it('two payments at the same moment book one', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    const results = await Promise.all([pay(bill.id), pay(bill.id)]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await paymentsOf(bill.id)).toHaveLength(1);
    expect(await cashOf(bill.id)).toHaveLength(1);
  });

  it('refuses a bill with nothing on it, a cancelled one, another store’s and one that is not there', async () => {
    const empty = (await open([line(noodles, '1')])).json();
    await cancelLine(empty.id, empty.items[0].id);
    const refusal = await pay(empty.id);
    refused(refusal, 400, 'bill_kosong');
    expect(refusal.json().error.message).toBe('Bill ini belum ada barangnya. Tambah barang dulu, atau batalkan bill.');
    expect(await paymentsOf(empty.id)).toHaveLength(0);
    const gone = (await open([line(noodles, '1')])).json();
    await cancelBill(gone.id);
    refused(await pay(gone.id), 409, 'bill_sudah_ditutup');
    const mine = (await open([line(noodles, '1')])).json();
    refused(await pay(mine.id, { paymentChannel: 'tunai' }, crypto.randomUUID(), B), 404, 'bill_tidak_ada');
    refused(await pay(crypto.randomUUID()), 404, 'bill_tidak_ada');
    expect((await audits(mine.id)).length).toBe(0);
    await clear(A.storeId);
  });

  it('does not count as a new transaction of the month: a bill opened before the limit can still be paid after it', async () => {
    const store = await h.store('toko-bayar-penuh');
    const product = await create(store, { name: 'Permen', kind: 'kemasan', unit: 'pcs', price: 500, initialStock: '1000' });
    const bill = (await open([line(product, '1')], 'Bu Ani', crypto.randomUUID(), store)).json();
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, store.storeId));
    const [{ id: userId }] = await h.t.owner.db.select({ id: h.s.users.id }).from(h.s.users).limit(1) as [{ id: string }];
    await h.t.owner.db.insert(h.s.orders).values(Array.from({ length: 99 }, (_, i) => ({
      storeId: store.storeId, buyerName: 'x', buyerPhone: '+628120000000', source: 'kasir' as const, status: 'selesai' as const,
      estimatedTotal: 1, finalTotal: 1, trackingTokenHash: `bukan-token-${i}-${crypto.randomUUID()}`, createdAt: new Date(), buyerUserId: userId,
    })));
    refused(await open([line(product, '1')], 'Bu Ina', crypto.randomUUID(), store), 409, 'transaksi_penuh');
    const response = await pay(bill.id, { paymentChannel: 'tunai' }, crypto.randomUUID(), store);
    expect(response.statusCode, response.body).toBe(200);
  });
});

describe('paying a bill on credit (bon)', () => {
  let customer: { id: string };
  const owed = async (id: string) => {
    const response = await h.request('GET', `${M(A.storeId)}/customers`, A.cookie);
    return (response.json().items as { id: string; balance: number }[]).find((c) => c.id === id)!.balance;
  };
  const onBon = (orderId: string, customerId = customer.id, key?: string, cookie = A.cookie) =>
    pay(orderId, { paymentChannel: 'bon', customerId }, key, A, cookie);

  beforeAll(async () => {
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    const response = await h.request('POST', `${M(A.storeId)}/customers`, A.cookie, { name: 'Bu Ani', creditLimit: 50000 });
    expect(response.statusCode, response.body).toBe(201);
    customer = response.json();
  });

  it('puts the amount on the customer’s bon and books no money', async () => {
    const before = await owed(customer.id);
    const bill = (await open([line(noodles, '2')])).json();
    const response = await onBon(bill.id);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().status).toBe('selesai');
    expect(await owed(customer.id)).toBe(before + 7000);
    expect(await debtsOf(bill.id)).toMatchObject([{ kind: 'utang', amount: 7000, customerId: customer.id }]);
    expect(await cashOf(bill.id)).toHaveLength(0);
    expect(await paymentsOf(bill.id)).toHaveLength(0);
  });

  it('twice is one debt; to another customer is refused', async () => {
    const other = (await h.request('POST', `${M(A.storeId)}/customers`, A.cookie, { name: 'Pak Edi' })).json();
    const bill = (await open([line(noodles, '1')])).json();
    const before = await owed(customer.id);
    expect((await onBon(bill.id)).statusCode).toBe(200);
    expect((await onBon(bill.id)).statusCode).toBe(200);
    expect(await owed(customer.id)).toBe(before + 3500);
    expect(await debtsOf(bill.id)).toHaveLength(1);
    refused(await onBon(bill.id, other.id), 409, 'kunci_dipakai');
    refused(await pay(bill.id), 409, 'kunci_dipakai');
  });

  it('respects the customer’s limit and writes nothing when over it', async () => {
    const room = 50000 - (await owed(customer.id));
    const bill = (await open([line(rice, String(Math.floor(room / 14000) + 1))])).json();
    const stockBefore = await state(rice);
    refused(await onBon(bill.id), 409, 'melebihi_batas_bon');
    expect(await debtsOf(bill.id)).toHaveLength(0);
    expect((await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, bill.id)))[0]!.status).toBe('bill_terbuka');
    expect(await state(rice)).toEqual(stockBefore);
    await cancelBill(bill.id);
  });

  it('is refused for an unknown customer, and for a clerk without bon permission', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    refused(await onBon(bill.id, crypto.randomUUID()), 404, 'pelanggan_tidak_ada');
    const clerk = await h.member(A.storeId, 'karyawan');
    refused(await onBon(bill.id, customer.id, undefined, clerk.cookie), 403, 'tidak_diizinkan');
    expect(await debtsOf(bill.id)).toHaveLength(0);
    await cancelBill(bill.id);
  });

  it('is open on Pemula too, which has every Pedagang feature but the stock report', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect((await onBon(bill.id)).statusCode).toBe(200);
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
  });

  it('refuses a payment key already used for another bill’s debt', async () => {
    const key = crypto.randomUUID();
    const one = (await open([line(noodles, '1')])).json();
    const two = (await open([line(noodles, '1')])).json();
    expect((await onBon(one.id, customer.id, key)).statusCode).toBe(200);
    refused(await onBon(two.id, customer.id, key), 409, 'kunci_dipakai');
    expect(await debtsOf(two.id)).toHaveLength(0);
    await cancelBill(two.id);
  });
});

describe('voiding a paid bill', () => {
  it('is refused on a bill that is still open: it can only be cancelled as a bill, and the refusal is audited', async () => {
    const bill = (await open([line(noodles, '2')])).json();
    const stockBefore = await state(noodles);
    refused(await voidSale(bill.id), 409, 'bill_belum_dibayar');
    expect((await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, bill.id)))[0]!.status).toBe('bill_terbuka');
    expect(await state(noodles)).toEqual(stockBefore);
    expect((await audits(bill.id)).filter((a) => a.action === 'kasir.dibatalkan' && a.result === 'ditolak')).toHaveLength(1);
    await cancelBill(bill.id);
  });

  it('after a line was cancelled returns stock once: stock and value end as they were before the bill, and the cash is reversed', async () => {
    await clear(A.storeId);
    const noodlesBefore = await state(noodles);
    const riceBefore = await state(rice);
    const bill = (await open([line(noodles, '3'), line(rice, '2')])).json();
    await cancelLine(bill.id, bill.items.find((i: { productId: string }) => i.productId === noodles.id).id);
    expect((await pay(bill.id)).statusCode).toBe(200);
    const response = await voidSale(bill.id);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().status).toBe('dibatalkan');
    expect(await state(noodles)).toEqual(noodlesBefore);
    expect(await state(rice)).toEqual(riceBefore);
    const entries = await cashOf(bill.id);
    expect(entries).toHaveLength(2);
    expect(entries.reduce((sum, e) => sum + (e.direction === 'masuk' ? e.amount : -e.amount), 0)).toBe(0);
  });

  it('a bill paid on credit takes the debt off the bon again', async () => {
    const customer = (await h.request('POST', `${M(A.storeId)}/customers`, A.cookie, { name: 'Bu Void' })).json();
    const before = await state(noodles);
    const bill = (await open([line(noodles, '2'), line(noodles, '1')])).json();
    await cancelLine(bill.id, bill.items.find((i: { requestedQuantity: string }) => Number(i.requestedQuantity) === 1).id);
    expect((await pay(bill.id, { paymentChannel: 'bon', customerId: customer.id })).statusCode).toBe(200);
    expect((await voidSale(bill.id)).statusCode).toBe(200);
    expect(await state(noodles)).toEqual(before);
    const balanceNow = (await h.request('GET', `${M(A.storeId)}/customers`, A.cookie)).json().items.find((c: { id: string }) => c.id === customer.id).balance;
    expect(balanceNow).toBe(0);
    expect(await debtsOf(bill.id)).toHaveLength(2);
  });
});

describe('cancelling a line of weighed and multi-unit goods', () => {
  it('restores stock on hand and value exactly', async () => {
    const weighed = await create(A, { name: 'Bawang bill', kind: 'timbang', unit: 'kg', price: 40000, tracksStock: true });
    await stock(A.storeId, weighed.id, '10', 300000);
    const boxed = await create(A, { name: 'Mi dus', kind: 'kemasan', unit: 'pcs', price: 3500, units: [{ name: 'dus', content: '40', price: 120000 }] });
    await stock(A.storeId, boxed.id, '200', 500000);
    const weighedBefore = await balance(weighed);
    const boxedBefore = await balance(boxed);
    const bill = (await open([line(weighed, '0.500'), { productId: boxed.id, unitId: boxed.units[1]!.id, quantity: '2' }])).json();
    expect(Number((await balance(weighed)).onHand)).toBe(9.5);
    expect(Number((await balance(boxed)).onHand)).toBe(120);
    for (const item of bill.items) expect((await cancelLine(bill.id, item.id)).statusCode).toBe(200);
    for (const [p, was] of [[weighed, weighedBefore], [boxed, boxedBefore]] as const) {
      const now = await balance(p);
      expect([Number(now.onHand), now.value]).toEqual([Number(was.onHand), was.value]);
    }
    await clear(A.storeId);
  });
});

async function listBill() {
  return (await list()).json().items as { id: string }[];
}

describe('an open bill stays out of reports and lists until it is paid', () => {
  const orders = (query = '') => h.request('GET', `${M(A.storeId)}/orders${query}`, A.cookie);
  const day = (date: string, store = A) => h.request('GET', `${M(store.storeId)}/pos-sales?date=${date}`, store.cookie);
  const withClock = async (at: Date, fn: () => Promise<void>) => {
    const before = h.clock.now;
    h.clock.now = at;
    try { await fn(); } finally { h.clock.now = before; }
  };

  it('is not on the online order board, with or without the status filter', async () => {
    await clear(A.storeId);
    const bill = (await open([line(noodles, '1')])).json();
    const all = (await orders('?limit=100')).json().items as { id: string }[];
    expect(all.some((o) => o.id === bill.id)).toBe(false);
    expect((await orders('?status=bill_terbuka')).json().items).toEqual([]);
    await cancelBill(bill.id);
  });

  it('cannot be read as an order by its id while it is open, but can once it is paid', async () => {
    await clear(A.storeId);
    const bill = (await open([line(noodles, '1')])).json();
    const open404 = await h.request('GET', `${M(A.storeId)}/orders/${bill.id}`, A.cookie);
    expect(open404.statusCode).toBe(404);
    expect(open404.json().error.code).toBe('pesanan_tidak_ditemukan');
    expect((await pay(bill.id)).statusCode).toBe(200);
    const paid = await h.request('GET', `${M(A.storeId)}/orders/${bill.id}`, A.cookie);
    expect(paid.statusCode, paid.body).toBe(200);
    expect(paid.json().status).toBe('selesai');
  });

  it('is not in the Kasir history nor in the day total; once paid it is, with the paid amount', async () => {
    await clear(A.storeId);
    const bill = (await open([line(noodles, '2')])).json();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(h.clock.now);
    const before = (await day(date)).json();
    expect(before.items.some((o: { id: string }) => o.id === bill.id)).toBe(false);
    expect((await pay(bill.id)).statusCode).toBe(200);
    const after = (await day(date)).json();
    expect(after.items.some((o: { id: string }) => o.id === bill.id)).toBe(true);
    expect(after.total).toBe(before.total + 7000);
  });

  it('a cancelled open bill never reaches the history', async () => {
    const bill = (await open([line(noodles, '1')])).json();
    await cancelBill(bill.id);
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(h.clock.now);
    expect((await day(date)).json().items.some((o: { id: string }) => o.id === bill.id)).toBe(false);
  });

  it('opened on one day and paid the next belongs to the day it was paid, like its cash entry', async () => {
    await clear(A.storeId);
    const openedAt = h.clock.now;
    const bill = (await open([line(noodles, '1')])).json();
    const paidAt = new Date(openedAt.getTime() + 20 * 3_600_000);
    await withClock(paidAt, async () => {
      expect((await pay(bill.id)).statusCode).toBe(200);
    });
    const [{ timezone }] = await h.t.owner.db.select({ timezone: h.s.stores.timezone }).from(h.s.stores).where(eq(h.s.stores.id, A.storeId)) as [{ timezone: string }];
    const local = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(at);
    expect(local(paidAt)).not.toBe(local(openedAt));
    const listed = async (date: string) => ((await day(date)).json().items as { id: string }[]).some((o) => o.id === bill.id);
    expect(await listed(local(openedAt))).toBe(false);
    expect(await listed(local(paidAt))).toBe(true);
    expect((await cashOf(bill.id))[0]!.date).toBe(local(paidAt));
  });

  it('can be voided within 24 hours of the payment even when it was opened more than 24 hours earlier; 25 hours after payment it is refused', async () => {
    await clear(A.storeId);
    const openedAt = h.clock.now;
    const bill = (await open([line(noodles, '1')])).json();
    const paidAt = new Date(openedAt.getTime() + 30 * 3_600_000);
    await withClock(paidAt, async () => { expect((await pay(bill.id)).statusCode).toBe(200); });
    await withClock(new Date(paidAt.getTime() + 25 * 3_600_000), async () => { refused(await voidSale(bill.id), 409, 'lewat_batas_waktu'); });
    await withClock(new Date(paidAt.getTime() + 1 * 3_600_000), async () => {
      const response = await voidSale(bill.id);
      expect(response.statusCode, response.body).toBe(200);
    });
  });

  it('does not touch the cash book receivables, the profit report, the cash report or the customers list', async () => {
    await clear(A.storeId);
    const get = async () => ({
      summary: (await h.request('GET', `${M(A.storeId)}/cash/summary`, A.cookie)).json(),
      profit: (await h.request('GET', `${M(A.storeId)}/profit/report`, A.cookie)).json(),
      report: (await h.request('GET', `${M(A.storeId)}/cash/report`, A.cookie)).json(),
      customers: (await h.request('GET', `${M(A.storeId)}/customers`, A.cookie)).json(),
    });
    const before = await get();
    const bill = (await open([line(noodles, '5'), line(rice, '2')])).json();
    expect(await get()).toEqual(before);
    await cancelBill(bill.id);
    expect(await get()).toEqual(before);
  });

  it('opening several bills (buyer number "-") does not trip the open-order limit of online orders', async () => {
    const store = await h.store('toko-lima-bill');
    const product = await create(store, { name: 'Permen', kind: 'kemasan', unit: 'pcs', price: 500, initialStock: '1000' });
    for (let i = 0; i < 5; i += 1) expect((await open([line(product, '1')], `Bill ${i}`, crypto.randomUUID(), store)).statusCode).toBe(201);
    const limit = await h.t.owner.db.execute(sql`select batas_pesanan_nomor(${store.storeId}, '-', 3, 3, 30, now()) as r`);
    expect((limit.rows[0] as { r: string | null }).r).toBeNull();
  });

  it('counts once toward the month’s transactions while open, and not at all once cancelled', async () => {
    const store = await h.store('toko-kuota-bill');
    const product = await create(store, { name: 'Permen', kind: 'kemasan', unit: 'pcs', price: 500, initialStock: '1000' });
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, store.storeId));
    const [{ id: userId }] = await h.t.owner.db.select({ id: h.s.users.id }).from(h.s.users).limit(1) as [{ id: string }];
    // The store may already have orders of its own: move them out of the month under test.
    await h.t.owner.db.update(h.s.orders).set({ createdAt: new Date('2026-01-01T00:00:00Z') }).where(eq(h.s.orders.storeId, store.storeId));
    await h.t.owner.db.insert(h.s.orders).values(Array.from({ length: 98 }, (_, i) => ({
      storeId: store.storeId, buyerName: 'x', buyerPhone: '+628120000000', source: 'kasir' as const, status: 'selesai' as const,
      estimatedTotal: 1, finalTotal: 1, trackingTokenHash: `bukan-token-${i}-${crypto.randomUUID()}`, createdAt: h.clock.now, buyerUserId: userId,
    })));
    const first = await open([line(product, '1')], 'Satu', crypto.randomUUID(), store);
    expect(first.statusCode, first.body).toBe(201);          // 98 + 1 = 99: a bill is one transaction, however many lines
    await add(first.json().id, [line(product, '1')], crypto.randomUUID(), store);
    const second = await open([line(product, '1')], 'Dua', crypto.randomUUID(), store);
    expect(second.statusCode, second.body).toBe(201);        // 100
    refused(await open([line(product, '1')], 'Tiga', crypto.randomUUID(), store), 409, 'transaksi_penuh');
    await cancelBill(second.json().id, undefined, store);
    expect((await open([line(product, '1')], 'Tiga', crypto.randomUUID(), store)).statusCode).toBe(201); // the cancelled one counts zero
  });
});

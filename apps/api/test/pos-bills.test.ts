/** Kasir open bills: a tab kept for a buyer who is still shopping. Goods leave stock at once; nothing is paid or booked until the bill is paid. */
import { eq } from 'drizzle-orm';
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
    await cancelLine(bill.id, bill.items[2].id);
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

async function listBill() {
  return (await list()).json().items as { id: string }[];
}

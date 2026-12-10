/** Feature 4: suppliers and purchases. The goods come in with their cost, the money goes out, and cancelling reverses it all. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: Store, tail = '') => `/v1/merchant/stores/${store.storeId}${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
afterAll(() => h?.close());

async function paid(plan: 'pemula' | 'pedagang' = 'pedagang') {
  const store = await h.store(`kul-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
/** A stock-tracked pack product (whole units) and a weighed one, plus a "dus" of 12 for the pack. */
async function goods(store: Store) {
  const [pack] = await db().insert(h.s.products).values({ storeId: store.storeId, name: 'Mi instan', kind: 'kemasan', unit: 'pcs', tracksStock: true }).returning();
  const [weighed] = await db().insert(h.s.products).values({ storeId: store.storeId, name: 'Beras curah', kind: 'timbang', unit: 'kg', tracksStock: true }).returning();
  const [plain] = await db().insert(h.s.products).values({ storeId: store.storeId, name: 'Tanpa stok', kind: 'satuan', unit: 'ikat' }).returning();
  const [dus] = await db().insert(h.s.productUnits).values({ storeId: store.storeId, productId: pack!.id, name: 'dus', content: '12', price: 40_000 }).returning();
  return { pack: pack!, weighed: weighed!, plain: plain!, dus: dus! };
}
const stock = async (productId: string) => (await db().select().from(h.s.productStock).where(eq(h.s.productStock.productId, productId)))[0]!;
const buy = (store: Store, body: object, cookie = store.cookie, key = crypto.randomUUID()) =>
  h.request('POST', U(store, '/purchases'), cookie, body, { 'idempotency-key': key });
const line = (productId: string, quantity: string, totalCost: number, extra: object = {}) => ({ productId, quantity, totalCost, ...extra });
const cashOf = (store: Store) => db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.storeId, store.storeId));
const audits = (store: Store, action: string) => db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.action, action)));

describe('recording a purchase', () => {
  it('puts the goods in with their cost, writes the expense and the cash entry, and answers with the lines', async () => {
    const A = await paid();
    const g = await goods(A);
    const res = await buy(A, { note: 'Pasar subuh', items: [line(g.pack.id, '24', 48_000), line(g.weighed.id, '10.5', 126_000)] });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body).toMatchObject({ total: 174_000, note: 'Pasar subuh', supplier: null, voidedAt: null });
    expect(body.items.map((i: { productName: string; quantity: string; cost: number }) => [i.productName, i.quantity, i.cost]))
      .toEqual([['Beras curah', '10.5', 126_000], ['Mi instan', '24', 48_000]]);
    expect(await stock(g.pack.id)).toMatchObject({ onHand: '24.000', value: 48_000 });
    expect(await stock(g.weighed.id)).toMatchObject({ onHand: '10.500', value: 126_000 });
    const [expense] = await db().select().from(h.s.expenses).where(eq(h.s.expenses.storeId, A.storeId)).then((rows) => rows.filter((e) => e.amount === 174_000));
    expect(expense).toMatchObject({ category: 'kulakan', note: 'Pasar subuh', recordedBy: A.owner.id });
    const cash = (await cashOf(A)).filter((c) => c.expenseId === expense!.id);
    expect(cash).toHaveLength(1);
    expect(cash[0]).toMatchObject({ direction: 'keluar', amount: 174_000, source: 'pengeluaran' });
  });

  it('turns a selling unit into base units: 2 dus of 12 is 24 pieces, and the cost is for the lot', async () => {
    const A = await paid();
    const g = await goods(A);
    const res = await buy(A, { items: [line(g.pack.id, '2', 96_000, { unitId: g.dus.id })] });
    expect(res.statusCode).toBe(201);
    expect(res.json().items[0]).toMatchObject({ quantity: '24', cost: 96_000, unit: 'pcs' });
    expect(await stock(g.pack.id)).toMatchObject({ onHand: '24.000', value: 96_000 });
  });

  it('keeps the average cost right across purchases at different prices, and a sale then takes that average', async () => {
    const A = await paid();
    const g = await goods(A);
    await buy(A, { items: [line(g.pack.id, '10', 30_000)] }); // 3.000 each
    await buy(A, { items: [line(g.pack.id, '10', 50_000)] }); // 5.000 each
    expect(await stock(g.pack.id)).toMatchObject({ onHand: '20.000', value: 80_000 });
    // The same arithmetic the pickup uses (value / on hand = 4.000 each): 5 pieces leave with 20.000 of cost.
    const { costOfStock } = await import('@bakulanku/shared');
    expect(costOfStock(80_000, '20', '5')).toBe(20_000);
  });

  it('answers a retry with the same key with the same purchase, once; and refuses the key for another request', async () => {
    const A = await paid();
    const g = await goods(A);
    const key = crypto.randomUUID();
    const first = await buy(A, { items: [line(g.pack.id, '5', 10_000)] }, A.cookie, key);
    const again = await buy(A, { items: [line(g.pack.id, '5', 10_000)] }, A.cookie, key);
    expect(again.statusCode).toBe(201);
    expect(again.json().id).toBe(first.json().id);
    expect(await stock(g.pack.id)).toMatchObject({ onHand: '5.000', value: 10_000 });
    const other = await buy(A, { items: [line(g.pack.id, '5', 11_000)] }, A.cookie, key);
    expect(other.statusCode).toBe(409);
    expect(other.json().error.code).toBe('kunci_dipakai');
    const sameKey = crypto.randomUUID();
    const [a, b] = await Promise.all([1, 2].map(() => buy(A, { items: [line(g.weighed.id, '1', 5_000)] }, A.cookie, sameKey)));
    expect([a!.statusCode, b!.statusCode]).toEqual([201, 201]);
    expect(await stock(g.weighed.id)).toMatchObject({ onHand: '1.000', value: 5_000 });
  });

  it.each<[string, (g: Awaited<ReturnType<typeof goods>>) => object, number, string]>([
    ['a product whose stock is not kept', (g) => ({ items: [line(g.plain.id, '1', 1000)] }), 400, 'stok_tidak_dicatat'],
    ['a fractional quantity of a packed product', (g) => ({ items: [line(g.pack.id, '1.5', 1000)] }), 400, 'jumlah_pecahan'],
    ['the same product twice', (g) => ({ items: [line(g.pack.id, '1', 1000), line(g.pack.id, '2', 2000)] }), 400, 'validasi_gagal'],
    ['a zero cost', (g) => ({ items: [line(g.pack.id, '1', 0)] }), 400, 'validasi_gagal'],
    ['no lines', () => ({ items: [] }), 400, 'validasi_gagal'],
    ['a date in the future', (g) => ({ date: '2099-01-01', items: [line(g.pack.id, '1', 1000)] }), 400, 'tanggal_nanti'],
    ['a unit of another product', (g) => ({ items: [line(g.weighed.id, '1', 1000, { unitId: g.dus.id })] }), 400, 'satuan_tidak_ada'],
    ['a product that does not exist', () => ({ items: [line(crypto.randomUUID(), '1', 1000)] }), 404, 'produk_tidak_ada'],
    ['a supplier that does not exist', (g) => ({ supplierId: crypto.randomUUID(), items: [line(g.pack.id, '1', 1000)] }), 404, 'pemasok_tidak_ada'],
  ])('refuses %s and writes nothing', async (_label, makeBody, status, code) => {
    const A = await paid();
    const g = await goods(A);
    const before = { cash: (await cashOf(A)).length, expenses: (await db().select().from(h.s.expenses).where(eq(h.s.expenses.storeId, A.storeId))).length };
    const res = await buy(A, makeBody(g));
    expect(res.statusCode).toBe(status);
    if (code !== 'validasi_gagal') expect(res.json().error.code).toBe(code);
    expect((await cashOf(A)).length).toBe(before.cash);
    expect((await db().select().from(h.s.expenses).where(eq(h.s.expenses.storeId, A.storeId))).length).toBe(before.expenses);
    expect(await db().select().from(h.s.purchases).where(eq(h.s.purchases.storeId, A.storeId))).toEqual([]);
  });

  it('its expense cannot be voided on its own, and an old date is a clear 400', async () => {
    const A = await paid();
    const g = await goods(A);
    const made = (await buy(A, { items: [line(g.pack.id, '2', 8_000)] })).json();
    expect((await buy(A, { date: '1999-01-01', items: [line(g.pack.id, '1', 1000)] })).json().error.code).toBe('tanggal_lama');
    const [expense] = (await db().select().from(h.s.expenses).where(eq(h.s.expenses.storeId, A.storeId))).filter((e) => e.amount === 8_000);
    const res = await h.request('POST', U(A, `/expenses/${expense!.id}/void`), A.cookie, { reason: 'Salah catat' });
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'pengeluaran_kulakan']);
    expect((await h.request('POST', U(A, `/purchases/${made.id}/void`), A.cookie, { reason: 'Salah catat' })).statusCode).toBe(200);
  });

  it('cannot use another store\'s product or supplier, and not an inactive supplier', async () => {
    const A = await paid();
    const B = await paid();
    const mine = await goods(A);
    const theirs = await goods(B);
    const supplierOfB = (await h.request('POST', U(B, '/suppliers'), B.cookie, { name: 'Pasar B' })).json();
    expect((await buy(A, { items: [line(theirs.pack.id, '1', 1000)] })).statusCode).toBe(404);
    expect((await buy(A, { supplierId: supplierOfB.id, items: [line(mine.pack.id, '1', 1000)] })).statusCode).toBe(404);
    const own = (await h.request('POST', U(A, '/suppliers'), A.cookie, { name: 'Pak Haji' })).json();
    await h.request('PATCH', U(A, `/suppliers/${own.id}`), A.cookie, { isActive: false });
    expect((await buy(A, { supplierId: own.id, items: [line(mine.pack.id, '1', 1000)] })).statusCode).toBe(404);
    expect(await stock(mine.pack.id)).toMatchObject({ onHand: '0.000' });
  });

  it('names the supplier on the purchase and in the list', async () => {
    const A = await paid();
    const g = await goods(A);
    const supplier = (await h.request('POST', U(A, '/suppliers'), A.cookie, { name: 'Pak Haji', phone: '081234567890' })).json();
    const made = (await buy(A, { supplierId: supplier.id, date: '2026-12-05', items: [line(g.pack.id, '3', 9_000)] })).json();
    expect(made.supplier).toEqual({ id: supplier.id, name: 'Pak Haji' });
    const listed = (await h.request('GET', U(A, '/purchases?from=2026-12-05&to=2026-12-05'), A.cookie)).json();
    expect(listed.items).toEqual([expect.objectContaining({ id: made.id, supplierName: 'Pak Haji', total: 9_000, itemCount: 1, voidedAt: null })]);
    expect((await h.request('GET', U(A, `/purchases/${made.id}`), A.cookie)).json().items).toHaveLength(1);
  });
});

describe('who may', () => {
  it('Pemula gets 403 fitur_paket for everything here', async () => {
    const P = await paid('pemula');
    for (const [method, tail] of [['GET', '/suppliers'], ['GET', '/purchases']] as const) {
      const res = await h.request(method, U(P, tail), P.cookie);
      expect([res.statusCode, res.json().error.code]).toEqual([403, 'fitur_paket']);
    }
  });

  it('an employee needs the grant to record, and never gets to cancel', async () => {
    const A = await paid();
    const g = await goods(A);
    const without = await h.member(A.storeId, 'karyawan', { 'produk.ubah': true });
    expect((await buy(A, { items: [line(g.pack.id, '1', 1000)] }, without.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', U(A, '/purchases'), without.cookie)).statusCode).toBe(403);
    const granted = await h.member(A.storeId, 'karyawan', { 'kulakan.catat': true, 'kulakan.batalkan': true });
    const made = await buy(A, { items: [line(g.pack.id, '1', 1000)] }, granted.cookie);
    expect(made.statusCode).toBe(201);
    expect(made.json().items[0].cost).toBe(1000);
    expect((await h.request('POST', U(A, `/purchases/${made.json().id}/void`), granted.cookie, { reason: 'Salah catat' })).statusCode).toBe(403);
    expect((await audits(A, 'kulakan.batalkan')).filter((a) => a.result === 'ditolak' && a.actorRole === 'karyawan').length).toBe(1);
  });

  it('keeps stores apart', async () => {
    const A = await paid();
    const B = await paid();
    const g = await goods(A);
    const made = (await buy(A, { items: [line(g.pack.id, '1', 1000)] })).json();
    expect((await h.request('GET', U(A, `/purchases/${made.id}`), B.cookie)).statusCode).toBe(404);
    expect((await h.request('GET', U(B, `/purchases/${made.id}`), B.cookie)).statusCode).toBe(404);
    expect((await h.request('POST', U(B, `/purchases/${made.id}/void`), B.cookie, { reason: 'Coba saja' })).statusCode).toBe(404);
    expect((await h.request('GET', U(B, '/purchases'), B.cookie)).json().items).toEqual([]);
  });
});

describe('cancelling', () => {
  it('reverses the stock, the expense and the cash, keeps every row, and audits', async () => {
    const A = await paid();
    const g = await goods(A);
    const made = (await buy(A, { items: [line(g.pack.id, '10', 30_000)] })).json();
    const res = await h.request('POST', U(A, `/purchases/${made.id}/void`), A.cookie, { reason: 'Barang tidak jadi dikirim' });
    expect(res.statusCode).toBe(200);
    expect(res.json().voidedAt).not.toBeNull();
    expect(await stock(g.pack.id)).toMatchObject({ onHand: '0.000', value: 0 });
    const cash = (await cashOf(A)).filter((c) => c.amount === 30_000);
    expect(cash.map((c) => [c.direction, c.source]).sort()).toEqual([['keluar', 'pengeluaran'], ['masuk', 'koreksi']]);
    const [expense] = (await db().select().from(h.s.expenses).where(eq(h.s.expenses.storeId, A.storeId))).filter((e) => e.amount === 30_000);
    expect(expense!.voidedAt).not.toBeNull();
    const [entry] = await audits(A, 'kulakan.batal');
    expect(entry).toMatchObject({ result: 'berhasil', category: 'keuangan', reason: 'Barang tidak jadi dikirim', actorRole: 'pemilik' });
    expect((await db().select().from(h.s.purchaseItems).where(eq(h.s.purchaseItems.purchaseId, made.id)))).toHaveLength(1);
    const again = await h.request('POST', U(A, `/purchases/${made.id}/void`), A.cookie, { reason: 'Sekali lagi' });
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'sudah_dibatalkan']);
    expect((await audits(A, 'kulakan.batal')).some((a) => a.result === 'ditolak')).toBe(true);
  });

  it('refuses when part of the goods is already gone, and says to use a stock count', async () => {
    const A = await paid();
    const g = await goods(A);
    const made = (await buy(A, { items: [line(g.pack.id, '10', 30_000)] })).json();
    await db().insert(h.s.stockMovements).values({ storeId: A.storeId, productId: g.pack.id, kind: 'rusak', quantity: '-4', value: -12_000, reason: 'Rusak', recordedBy: A.owner.id });
    const res = await h.request('POST', U(A, `/purchases/${made.id}/void`), A.cookie, { reason: 'Salah catat' });
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'stok_sudah_terpakai']);
    expect(await stock(g.pack.id)).toMatchObject({ onHand: '6.000', value: 18_000 });
    expect((await audits(A, 'kulakan.batal'))[0]).toMatchObject({ result: 'ditolak' });
  });

  it('refuses a cancelled purchase\'s cash that was already corrected in the cash book', async () => {
    const A = await paid();
    const g = await goods(A);
    const made = (await buy(A, { items: [line(g.pack.id, '2', 8_000)] })).json();
    const [original] = (await cashOf(A)).filter((c) => c.amount === 8_000);
    await db().insert(h.s.cashEntries).values({ storeId: A.storeId, direction: 'masuk', amount: 8_000, source: 'koreksi', reversesId: original!.id, date: original!.date, recordedBy: A.owner.id });
    const res = await h.request('POST', U(A, `/purchases/${made.id}/void`), A.cookie, { reason: 'Salah catat' });
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'kas_sudah_dikoreksi']);
  });

  it('needs a fresh WhatsApp code, like every sensitive action', async () => {
    const A = await paid();
    const g = await goods(A);
    const made = (await buy(A, { items: [line(g.pack.id, '1', 1000)] })).json();
    const { createSession } = await import('../src/session');
    const cookie = `__Host-bk_session=${(await createSession(h.t.app.db, A.owner.id, h.clock.now)).token}`;
    const res = await h.app.inject({ method: 'POST', url: U(A, `/purchases/${made.id}/void`), payload: { reason: 'Salah catat' }, headers: { cookie, origin: 'https://bakulanku.test' } });
    expect([res.statusCode, res.json().error.code]).toEqual([403, 'reauth_required']);
    expect(await stock(g.pack.id)).toMatchObject({ onHand: '1.000' });
  });
});

describe('suppliers', () => {
  it('are added, listed without the inactive ones, renamed, and the number is masked and can be taken away', async () => {
    const A = await paid();
    const made = await h.request('POST', U(A, '/suppliers'), A.cookie, { name: 'Pak Haji', phone: '0812 3456 7890', note: 'Sayur' });
    expect(made.statusCode).toBe(201);
    expect(made.json().phone).not.toContain('34567');
    expect(made.json().phone).toMatch(/^0812\*+890$/);
    expect(made.body).not.toContain('+6281234567890');
    expect((await h.request('POST', U(A, '/suppliers'), A.cookie, { name: ' pak haji ' })).statusCode).toBe(409);
    expect((await h.request('PATCH', U(A, `/suppliers/${made.json().id}`), A.cookie, { name: 'Haji Umar', phone: null })).json()).toMatchObject({ name: 'Haji Umar', phone: null });
    await h.request('PATCH', U(A, `/suppliers/${made.json().id}`), A.cookie, { isActive: false });
    expect((await h.request('GET', U(A, '/suppliers'), A.cookie)).json().items).toEqual([]);
    expect((await h.request('GET', U(A, '/suppliers?includeInactive=true'), A.cookie)).json().items).toHaveLength(1);
    expect((await h.request('PATCH', U(A, `/suppliers/${made.json().id}`), A.cookie, {})).statusCode).toBe(400);
  });

  it('cannot be changed from another store, and the same name may exist in two stores', async () => {
    const A = await paid();
    const B = await paid();
    const mine = (await h.request('POST', U(A, '/suppliers'), A.cookie, { name: 'Pak Haji' })).json();
    expect((await h.request('PATCH', U(B, `/suppliers/${mine.id}`), B.cookie, { name: 'Dibajak' })).statusCode).toBe(404);
    expect((await h.request('PATCH', U(A, `/suppliers/${mine.id}`), B.cookie, { name: 'Dibajak' })).statusCode).toBe(404);
    expect((await h.request('POST', U(B, '/suppliers'), B.cookie, { name: 'Pak Haji' })).statusCode).toBe(201);
  });
});

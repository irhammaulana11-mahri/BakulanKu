/** Feature 4: stock count. Start writes down the books, counting fills in what was there, finishing adjusts stock once. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: Store, tail = '') => `/v1/merchant/stores/${store.storeId}/stock-takes${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
afterAll(() => h?.close());

async function setup(plan: 'pemula' | 'pedagang' = 'pedagang') {
  const store = await h.store(`opn-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  const [pack] = await db().insert(h.s.products).values({ storeId: store.storeId, name: 'Mi instan', kind: 'kemasan', unit: 'pcs', tracksStock: true }).returning();
  const [weighed] = await db().insert(h.s.products).values({ storeId: store.storeId, name: 'Beras', kind: 'timbang', unit: 'kg', tracksStock: true }).returning();
  const [plain] = await db().insert(h.s.products).values({ storeId: store.storeId, name: 'Kangkung', kind: 'satuan', unit: 'ikat' }).returning();
  const receive = (productId: string, quantity: string, value: number) => db().insert(h.s.stockMovements)
    .values({ storeId: store.storeId, productId, kind: 'masuk', quantity, value, recordedBy: store.owner.id });
  await receive(pack!.id, '10', 30_000);
  await receive(weighed!.id, '5', 60_000);
  return { store, pack: pack!, weighed: weighed!, plain: plain! };
}
const stock = async (productId: string) => (await db().select().from(h.s.productStock).where(eq(h.s.productStock.productId, productId)))[0]!;
const start = (store: Store, cookie = store.cookie) => h.request('POST', U(store), cookie, {});
const count = (store: Store, id: string, counts: object[]) => h.request('PATCH', U(store, `/${id}/counts`), store.cookie, { counts });
const finish = (store: Store, id: string, cookie = store.cookie) => h.request('POST', U(store, `/${id}/finish`), cookie, {});
const audits = (store: Store, action: string) => db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.action, action)));

describe('a stock count', () => {
  it('lists every stocked product with the books of that moment, and not the unstocked ones', async () => {
    const { store } = await setup();
    const res = await start(store);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ status: 'berjalan', lineCount: 2, countedCount: 0, finishedAt: null });
    expect(res.json().lines.map((l: { productName: string; recorded: string; counted: null }) => [l.productName, l.recorded, l.counted])).toEqual([['Beras', '5', null], ['Mi instan', '10', null]]);
    expect((await audits(store, 'stok.opname_mulai'))[0]).toMatchObject({ category: 'keuangan', actorRole: 'pemilik' });
  });

  it('allows only one at a time, and nothing to count is refused', async () => {
    const { store } = await setup();
    await start(store);
    const second = await start(store);
    expect([second.statusCode, second.json().error.code]).toEqual([409, 'opname_berjalan']);
    const empty = await h.store(`opn-${++n}`);
    await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, empty.storeId));
    expect((await start(empty)).json().error.code).toBe('tidak_ada_barang_berstok');
    expect((await audits(empty, 'stok.opname_mulai')).map((a) => a.result)).toEqual(['ditolak']);
    expect((await audits(store, 'stok.opname_mulai')).map((a) => a.result).sort()).toEqual(['berhasil', 'ditolak']);
    expect(await db().select().from(h.s.stockTakes).where(eq(h.s.stockTakes.storeId, empty.storeId))).toEqual([]);
  });

  it('records counts, shows the difference, and adjusts stock with its cost when finished', async () => {
    const { store, pack, weighed } = await setup();
    const take = (await start(store)).json();
    const counted = await count(store, take.id, [{ productId: pack.id, counted: '7' }, { productId: weighed.id, counted: '5.5' }]);
    expect(counted.statusCode).toBe(200);
    expect(counted.json().countedCount).toBe(2);
    expect(counted.json().lines.map((l: { difference: string }) => l.difference)).toEqual(['0.5', '-3']);
    expect(await stock(pack.id)).toMatchObject({ onHand: '10.000', value: 30_000 });
    const done = await finish(store, take.id);
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({ status: 'selesai' });
    expect(done.json().finishedAt).not.toBeNull();
    expect(done.json().lines.map((l: { adjustment: string }) => l.adjustment)).toEqual(['0.5', '-3']);
    expect(await stock(pack.id)).toMatchObject({ onHand: '7.000', value: 21_000 });
    expect(await stock(weighed.id)).toMatchObject({ onHand: '5.500', value: 60_000 });
    const moves = await db().select().from(h.s.stockMovements).where(eq(h.s.stockMovements.stockTakeId, take.id));
    expect(moves.map((m) => [m.kind, m.reason])).toEqual([['penyesuaian', 'Stok opname'], ['penyesuaian', 'Stok opname']].map((x) => x));
    expect((await audits(store, 'stok.opname_selesai'))[0]!.detail).toEqual({ counted: 2, adjusted: 2 });
  });

  it('leaves what was not counted alone, and writes nothing for a product whose count equals the books', async () => {
    const { store, pack, weighed } = await setup();
    const take = (await start(store)).json();
    await count(store, take.id, [{ productId: pack.id, counted: '10' }]);
    await finish(store, take.id);
    expect(await db().select().from(h.s.stockMovements).where(eq(h.s.stockMovements.stockTakeId, take.id))).toEqual([]);
    expect(await stock(weighed.id)).toMatchObject({ onHand: '5.000' });
  });

  it('works against the balance at the end: a sale during the count is not missing goods', async () => {
    const { store, pack } = await setup();
    const take = (await start(store)).json();
    await db().insert(h.s.stockMovements).values({ storeId: store.storeId, productId: pack.id, kind: 'rusak', quantity: '-2', value: -6_000, reason: 'Rusak', recordedBy: store.owner.id });
    await count(store, take.id, [{ productId: pack.id, counted: '8' }]);
    const done = await finish(store, take.id);
    expect(done.json().lines.find((l: { productId: string }) => l.productId === pack.id)).toMatchObject({ recorded: '10', counted: '8', difference: '-2', adjustment: '0' });
    expect(await stock(pack.id)).toMatchObject({ onHand: '8.000', value: 24_000 });
  });

  it('is final once finished, and finishing needs at least one count', async () => {
    const { store, pack } = await setup();
    const take = (await start(store)).json();
    expect((await finish(store, take.id)).json().error.code).toBe('belum_ada_hitungan');
    await count(store, take.id, [{ productId: pack.id, counted: '9' }]);
    await finish(store, take.id);
    expect((await finish(store, take.id)).json().error.code).toBe('opname_selesai');
    expect((await count(store, take.id, [{ productId: pack.id, counted: '1' }])).json().error.code).toBe('opname_selesai');
    expect((await start(store)).statusCode).toBe(201);
    expect(await stock(pack.id)).toMatchObject({ onHand: '9.000' });
    // Every refusal above is on record, with its code.
    const refused = [...await audits(store, 'stok.opname_selesai'), ...await audits(store, 'stok.opname_hitung')].filter((a) => a.result === 'ditolak');
    expect(refused.map((a) => (a.detail as { code: string }).code).sort()).toEqual(['belum_ada_hitungan', 'opname_selesai', 'opname_selesai']);
  });

  it.each<[string, (ids: { pack: string; plain: string }) => object[], string]>([
    ['a fraction of a pack', ({ pack }) => [{ productId: pack, counted: '1.5' }], 'jumlah_pecahan'],
    ['a product that is not in the count', ({ plain }) => [{ productId: plain, counted: '1' }], 'barang_tidak_ikut_opname'],
  ])('refuses %s and changes nothing', async (_label, rows, code) => {
    const { store, pack, plain } = await setup();
    const take = (await start(store)).json();
    const res = await count(store, take.id, rows({ pack: pack.id, plain: plain.id }));
    expect([res.statusCode, res.json().error.code]).toEqual([400, code]);
    expect((await h.request('GET', U(store, `/${take.id}`), store.cookie)).json().countedCount).toBe(0);
  });

  it('a negative or repeated count is a validation error', async () => {
    const { store, pack } = await setup();
    const take = (await start(store)).json();
    expect((await count(store, take.id, [{ productId: pack.id, counted: '-1' }])).statusCode).toBe(400);
    expect((await count(store, take.id, [{ productId: pack.id, counted: '1' }, { productId: pack.id, counted: '2' }])).statusCode).toBe(400);
    expect((await count(store, take.id, [])).statusCode).toBe(400);
  });
});

describe('who may', () => {
  it('Pemula gets 403 fitur_paket', async () => {
    const { store } = await setup('pemula');
    const res = await start(store);
    expect([res.statusCode, res.json().error.code]).toEqual([403, 'fitur_paket']);
  });

  it('an employee never gets in, whatever was granted, and the refusal is audited', async () => {
    const { store } = await setup();
    const member = await h.member(store.storeId, 'karyawan', { 'produk.ubah': true, 'kulakan.catat': true });
    expect((await start(store, member.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', U(store), member.cookie)).statusCode).toBe(403);
    expect((await audits(store, 'stok.opname')).some((a) => a.result === 'ditolak')).toBe(true);
  });

  it('keeps stores apart', async () => {
    const A = await setup();
    const B = await setup();
    const take = (await start(A.store)).json();
    expect((await h.request('GET', U(B.store, `/${take.id}`), B.store.cookie)).statusCode).toBe(404);
    expect((await count(B.store, take.id, [{ productId: B.pack.id, counted: '1' }])).statusCode).toBe(404);
    expect((await finish(B.store, take.id)).statusCode).toBe(404);
    expect((await h.request('GET', U(B.store), B.store.cookie)).json().items).toEqual([]);
    expect((await h.request('GET', U(A.store), A.store.cookie)).json().items).toHaveLength(1);
  });
});

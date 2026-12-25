/** RSP-2: moving stock between the stalls of one Juragan owner: stock summary, transfer, undo, copying a good, and who may do any of it. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
afterAll(() => h?.close());

async function group(plan: 'pemula' | 'pedagang' | 'juragan' = 'juragan') {
  const main = await h.store(`trf-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, main.storeId));
  const [market] = await db().select().from(h.s.markets);
  const res = await h.request('POST', U(main, '/stalls'), main.cookie, { name: `Cabang ${++n}`, marketId: market!.id, goodsCategory: 'sembako' });
  return { main, branch: { storeId: res.json().storeId as string, cookie: main.cookie }, status: res.statusCode };
}
/** A tracked good with stock on hand, put in by the database directly. */
async function good(store: { storeId: string }, over: Partial<typeof h.s.products.$inferInsert> = {}, onHand = '10', value = 50_000) {
  const [row] = await db().insert(h.s.products).values({ storeId: store.storeId, name: `Barang ${++n}`, kind: 'satuan', unit: 'pcs', tracksStock: true, ...over }).returning();
  await db().update(h.s.productStock).set({ onHand, value }).where(eq(h.s.productStock.productId, row!.id));
  return row!;
}
const stockOf = async (product: { id: string }) => (await db().select().from(h.s.productStock).where(eq(h.s.productStock.productId, product.id)))[0]!;
let keyCounter = 0;
const move = (from: { storeId: string }, to: { storeId: string }, items: object[], cookie: string, extra: object = {}) =>
  h.request('POST', U(from, '/stalls/transfers'), cookie, { fromStoreId: from.storeId, toStoreId: to.storeId, items, ...extra }, { 'idempotency-key': `kunci-transfer-${++keyCounter}-${n}` });

describe('moving stock between stalls', () => {
  it('moves it in one go, answers with the record, and leaves the cash book alone', async () => {
    const { main, branch, status } = await group();
    expect(status).toBe(201);
    const a = await good(main, { name: 'Gula' }, '10', 50_000);
    const b = await good(branch, { name: 'Gula' }, '2', 12_000);
    const cashBefore = await db().select().from(h.s.cashEntries);
    const res = await move(main, branch, [{ fromProductId: a.id, toProductId: b.id, quantity: '4' }], main.cookie, { note: 'Cabang kehabisan' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      number: 1, status: 'selesai', note: 'Cabang kehabisan', fromStoreId: main.storeId, toStoreId: branch.storeId,
      items: [{ name: 'Gula', toName: 'Gula', unit: 'pcs', quantity: '4', costValue: 20_000 }],
    });
    expect(await stockOf(a)).toMatchObject({ onHand: '6.000', value: 30_000 });
    expect(await stockOf(b)).toMatchObject({ onHand: '6.000', value: 32_000 });
    expect(await db().select().from(h.s.cashEntries)).toHaveLength(cashBefore.length);
    const list = (await h.request('GET', U(branch, '/stalls/transfers'), main.cookie)).json();
    expect(list.items.map((t: { number: number }) => t.number)).toEqual([1]);
  });

  it('answers a retry with the same key by the same transfer, once', async () => {
    const { main, branch } = await group();
    const a = await good(main);
    const b = await good(branch);
    const send = () => h.request('POST', U(main, '/stalls/transfers'), main.cookie,
      { fromStoreId: main.storeId, toStoreId: branch.storeId, items: [{ fromProductId: a.id, toProductId: b.id, quantity: '1' }] }, { 'idempotency-key': 'kunci-sama-123' });
    const first = await send();
    const again = await send();
    expect(first.json().id).toBe(again.json().id);
    expect(await stockOf(a)).toMatchObject({ onHand: '9.000' });
  });

  it('explains every refusal in everyday words and writes nothing', async () => {
    const { main, branch } = await group();
    const a = await good(main, { unit: 'pcs' }, '2', 2_000);
    const bad = await good(branch, { unit: 'kg', kind: 'timbang' });
    const ok = await good(branch, { unit: 'pcs' });
    const tooMany = await move(main, branch, [{ fromProductId: a.id, toProductId: ok.id, quantity: '3' }], main.cookie);
    expect([tooMany.statusCode, tooMany.json().error.code]).toEqual([409, 'stok_kurang']);
    expect(tooMany.json().error.message).toContain('tidak cukup');
    const unit = await move(main, branch, [{ fromProductId: a.id, toProductId: bad.id, quantity: '1' }], main.cookie);
    expect([unit.statusCode, unit.json().error.code]).toEqual([409, 'satuan_beda']);
    const same = await move(main, main, [{ fromProductId: a.id, toProductId: a.id, quantity: '1' }], main.cookie);
    expect(same.statusCode).toBe(400);
    expect(await stockOf(a)).toMatchObject({ onHand: '2.000' });
    expect((await h.request('GET', U(main, '/stalls/transfers'), main.cookie)).json().items).toHaveLength(0);
  });

  it('is Juragan only and the owner\'s alone', async () => {
    const { main, branch } = await group();
    const a = await good(main);
    const b = await good(branch);
    await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, main.storeId));
    const down = await move(main, branch, [{ fromProductId: a.id, toProductId: b.id, quantity: '1' }], main.cookie);
    expect(down.statusCode).toBe(403);
    expect((await h.request('GET', U(main, '/stalls/stock'), main.cookie)).statusCode).toBe(403);
    await db().update(h.s.subscriptions).set({ plan: 'juragan' }).where(eq(h.s.subscriptions.storeId, main.storeId));
    const helper = await h.member(main.storeId, 'karyawan', ['stok.kelola'] as never);
    expect((await move(main, branch, [{ fromProductId: a.id, toProductId: b.id, quantity: '1' }], helper.cookie)).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'GET', url: U(main, '/stalls/transfers') })).statusCode).toBe(401);
    const stranger = await h.store(`trf-luar-${++n}`);
    const theirs = await good(stranger);
    const attempt = await move(main, stranger, [{ fromProductId: a.id, toProductId: theirs.id, quantity: '1' }], main.cookie);
    expect(attempt.statusCode).toBe(404);
    expect((await h.request('GET', U(main, '/stalls/transfers'), stranger.cookie)).statusCode).toBe(404);
    const attemptBy = await h.request('POST', U(main, '/stalls/transfers'), stranger.cookie,
      { fromStoreId: main.storeId, toStoreId: branch.storeId, items: [{ fromProductId: a.id, toProductId: b.id, quantity: '1' }] }, { 'idempotency-key': 'kunci-orang-luar' });
    expect([403, 404]).toContain(attemptBy.statusCode);
    expect(await stockOf(a)).toMatchObject({ onHand: '10.000' });
  });

  it('audits a transfer and its cancellation, and a refused cancellation too', async () => {
    const { main, branch } = await group();
    const a = await good(main);
    const b = await good(branch, {}, '0', 0);
    const made = (await move(main, branch, [{ fromProductId: a.id, toProductId: b.id, quantity: '3' }], main.cookie)).json();
    const voided = await h.request('POST', U(main, `/stalls/transfers/${made.id}/void`), main.cookie, { reason: 'Salah kirim' });
    expect(voided.statusCode).toBe(200);
    expect(voided.json()).toMatchObject({ status: 'dibatalkan', cancelReason: 'Salah kirim' });
    expect(await stockOf(a)).toMatchObject({ onHand: '10.000', value: 50_000 });
    const again = await h.request('POST', U(main, `/stalls/transfers/${made.id}/void`), main.cookie, { reason: 'Sekali lagi' });
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'sudah_dibatalkan']);
    const actions = await db().select({ a: h.s.auditLogs.action, r: h.s.auditLogs.result }).from(h.s.auditLogs)
      .where(and(eq(h.s.auditLogs.objectType, 'transfer_stok')));
    const mine = actions.map((x) => `${x.a}:${x.r}`);
    expect(mine).toEqual(expect.arrayContaining(['transfer_stok.buat:berhasil', 'transfer_stok.batal:berhasil', 'transfer_stok.batal:ditolak']));
  });

  it('refuses to cancel once the destination used what came in', async () => {
    const { main, branch } = await group();
    const a = await good(main);
    const b = await good(branch, {}, '0', 0);
    const made = (await move(main, branch, [{ fromProductId: a.id, toProductId: b.id, quantity: '3' }], main.cookie)).json();
    await db().insert(h.s.stockMovements).values({ storeId: branch.storeId, productId: b.id, kind: 'keluar', quantity: '-2', value: -2_000 });
    const res = await h.request('POST', U(main, `/stalls/transfers/${made.id}/void`), main.cookie, { reason: 'Salah kirim' });
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'stok_tujuan_kurang']);
  });
});

describe('stock of all stalls', () => {
  it('lists each stall\'s tracked goods, main first, with search and the attention filter', async () => {
    const { main, branch } = await group();
    await good(main, { name: 'Beras Pandan' }, '10', 1);
    await good(main, { name: 'Gula Habis' }, '0', 0);
    const low = await good(branch, { name: 'Gula Tipis' }, '2', 2);
    await db().update(h.s.productStock).set({ minimum: '3' }).where(eq(h.s.productStock.productId, low.id));
    await good(branch, { name: 'Tak Dilacak', tracksStock: false });
    const all = (await h.request('GET', U(branch, '/stalls/stock'), main.cookie)).json();
    expect(all.stalls.map((s: { isMain: boolean }) => s.isMain)).toEqual([true, false]);
    expect(all.stalls[1].items.map((i: { name: string }) => i.name)).toEqual(['Gula Tipis']);
    const gula = (await h.request('GET', U(main, '/stalls/stock?q=gula'), main.cookie)).json();
    expect(gula.stalls.map((s: { items: { name: string; level: string }[] }) => s.items.map((i) => `${i.name}:${i.level}`))).toEqual([['Gula Habis:habis'], ['Gula Tipis:menipis']]);
    const attention = (await h.request('GET', U(main, '/stalls/stock?level=perhatian'), main.cookie)).json();
    expect(attention.stalls[0].items.map((i: { name: string }) => i.name)).toEqual(['Gula Habis']);
    const percent = (await h.request('GET', U(main, '/stalls/stock?q=%25'), main.cookie)).json();
    expect(percent.stalls.every((s: { items: unknown[] }) => s.items.length === 0)).toBe(true);
  });
});

describe('copying a good to another stall', () => {
  it('makes the same good there with no stock, the destination\'s own category, and keeps tobacco with tobacco', async () => {
    const { main, branch } = await group();
    const source = await good(main, { name: 'Telur', unit: 'butir' }, '5', 5_000);
    const [cat] = await db().insert(h.s.categories).values({ storeId: branch.storeId, name: 'Telur & susu' }).returning();
    const res = await h.request('POST', U(main, '/stalls/product-copy'), main.cookie, { fromStoreId: main.storeId, productId: source.id, toStoreId: branch.storeId, categoryId: cat!.id });
    expect(res.statusCode).toBe(201);
    const [copy] = await db().select().from(h.s.products).where(eq(h.s.products.id, res.json().productId));
    expect(copy).toMatchObject({ storeId: branch.storeId, name: 'Telur', unit: 'butir', kind: 'satuan', tracksStock: true, categoryId: cat!.id });
    expect(await stockOf(copy!)).toMatchObject({ onHand: '0.000' });
    // Then it can receive a transfer.
    const moved = await move(main, branch, [{ fromProductId: source.id, toProductId: copy!.id, quantity: '2' }], main.cookie);
    expect(moved.statusCode).toBe(201);
    const [smoke] = await db().insert(h.s.categories).values({ storeId: main.storeId, name: 'Rokok', tobacco: true }).returning();
    const rokok = await good(main, { name: 'Rokok X', unit: 'bungkus', categoryId: smoke!.id });
    const wrong = await h.request('POST', U(main, '/stalls/product-copy'), main.cookie, { fromStoreId: main.storeId, productId: rokok.id, toStoreId: branch.storeId, categoryId: cat!.id });
    expect([wrong.statusCode, wrong.json().error.code]).toEqual([409, 'tembakau_beda']);
    const otherStore = await h.store(`trf-cat-${++n}`);
    const [foreign] = await db().insert(h.s.categories).values({ storeId: otherStore.storeId, name: 'Orang lain' }).returning();
    const stolen = await h.request('POST', U(main, '/stalls/product-copy'), main.cookie, { fromStoreId: main.storeId, productId: source.id, toStoreId: branch.storeId, categoryId: foreign!.id });
    expect([stolen.statusCode, stolen.json().error.code]).toEqual([400, 'kategori_tidak_ada']);
  });
});

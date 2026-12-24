/** Low stock: tracked, active goods that are empty or at/under their own minimum. Counts everything, lists the worst few. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: Store, query = '') => `/v1/merchant/stores/${store.storeId}/stock/low${query}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); }, 60_000);
afterAll(() => h?.close());

async function fresh(plan: 'pemula' | 'pedagang' = 'pemula') {
  const store = await h.store(`menipis-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
interface Seed { name: string; onHand: string; minimum?: string | null; tracks?: boolean; active?: boolean; ingredient?: boolean; unit?: string }
async function goods(store: Store, seed: Seed) {
  const [row] = await db().insert(h.s.products).values({
    storeId: store.storeId, name: seed.name, kind: 'satuan', unit: seed.unit ?? 'pcs', tracksStock: seed.tracks ?? true,
    isActive: seed.active ?? true, isIngredient: seed.ingredient ?? false,
  }).returning();
  // Creating a product already opens its balance row.
  await db().update(h.s.productStock).set({ onHand: seed.onHand, minimum: seed.minimum ?? null }).where(eq(h.s.productStock.productId, row!.id));
  return row!;
}
type Level = { productId: string; name: string; unit: string; onHand: string; minimum: string | null; level: 'habis' | 'menipis' };
const get = async (store: Store, query = '') => {
  const response = await h.request('GET', U(store, query), store.cookie);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as { emptyCount: number; lowCount: number; items: Level[] };
};

describe('low stock', () => {
  it('counts empty goods and goods at or under their minimum, and leaves the rest out', async () => {
    const store = await fresh();
    await goods(store, { name: 'Habis', onHand: '0', minimum: '5' });
    await goods(store, { name: 'Minus', onHand: '-2' });
    await goods(store, { name: 'Pas di batas', onHand: '5', minimum: '5' });
    await goods(store, { name: 'Di bawah batas', onHand: '3.5', minimum: '5' });
    await goods(store, { name: 'Aman', onHand: '6', minimum: '5' });
    await goods(store, { name: 'Tanpa batas', onHand: '1' });
    const report = await get(store);
    expect(report.emptyCount).toBe(2);
    expect(report.lowCount).toBe(2);
    expect(report.items.map((i) => [i.name, i.level])).toEqual([
      ['Habis', 'habis'], ['Minus', 'habis'], ['Di bawah batas', 'menipis'], ['Pas di batas', 'menipis'],
    ]);
    expect(report.items[2]).toMatchObject({ onHand: '3.5', minimum: '5', unit: 'pcs' });
  });

  it('skips goods that are not tracked or not active, and counts ingredients', async () => {
    const store = await fresh();
    await goods(store, { name: 'Tanpa lacak', onHand: '0', tracks: false });
    await goods(store, { name: 'Nonaktif', onHand: '0', active: false });
    await goods(store, { name: 'Tepung', onHand: '1', minimum: '2', ingredient: true, unit: 'kg' });
    const report = await get(store);
    expect(report.items.map((i) => i.name)).toEqual(['Tepung']);
    expect(report).toMatchObject({ emptyCount: 0, lowCount: 1 });
  });

  it('lists only the first few, empty ones before low ones, while the counts stay whole', async () => {
    const store = await fresh();
    for (let i = 1; i <= 7; i += 1) await goods(store, { name: `Menipis ${i}`, onHand: '1', minimum: '2' });
    await goods(store, { name: 'Habis', onHand: '0' });
    const report = await get(store, '?limit=3');
    expect(report.items.map((i) => i.name)).toEqual(['Habis', 'Menipis 1', 'Menipis 2']);
    expect(report).toMatchObject({ emptyCount: 1, lowCount: 7 });
    expect((await get(store)).items).toHaveLength(5);
  });

  it('is open to people who may see stock, on every plan, and rejects a wrong limit', async () => {
    const store = await fresh('pemula');
    expect((await h.request('GET', U(store), store.cookie)).statusCode).toBe(200);
    expect((await h.request('GET', U(store, '?limit=0'), store.cookie)).statusCode).toBe(400);
    expect((await h.request('GET', U(store, '?limit=11'), store.cookie)).statusCode).toBe(400);
    expect((await h.app.inject({ method: 'GET', url: U(store) })).statusCode).toBe(401);
    // A regular employee sees stock by default; a customer is not staff of the store and finds nothing.
    const staff = await h.member(store.storeId, 'karyawan');
    expect((await h.request('GET', U(store), staff.cookie)).statusCode).toBe(200);
    const customer = await h.member(store.storeId, 'pembeli');
    expect((await h.request('GET', U(store), customer.cookie)).statusCode).toBe(404);
  });

  it('never shows another store its goods', async () => {
    const mine = await fresh(), other = await fresh();
    await goods(mine, { name: 'Milik saya', onHand: '0' });
    expect(await get(other)).toEqual({ emptyCount: 0, lowCount: 0, items: [] });
  });
});

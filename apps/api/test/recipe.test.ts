/** Ingredients and recipes: the flag on a product, the plan's limit, what the shop window hides, and the recipe routes. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
type Product = { id: string; isIngredient: boolean; tracksStock: boolean; recipeCount: number; units: { id: string }[] };
const U = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}${tail}`;
let n = 0;

beforeAll(async () => { h = await createHarness(); }, 60_000);
afterAll(() => h?.close());

const make = async (store: Store, body: object, status = 201) => {
  const response = await h.request('POST', U(store, '/products'), store.cookie, { name: `Barang ${++n}`, kind: 'satuan', unit: 'porsi', price: 15_000, ...body });
  expect(response.statusCode, response.body).toBe(status);
  return response.json() as Product;
};
const rice = (store: Store, body: object = {}) => make(store, { kind: 'timbang', unit: 'kg', isIngredient: true, ...body });
const recipe = (store: Store, productId: string, items: Array<{ ingredientId: string; quantity: string }>, cookie = store.cookie) =>
  h.request('PUT', U(store, `/products/${productId}/recipe`), cookie, { items });
const code = (response: { statusCode: number; json: () => { error?: { code: string } } }) => [response.statusCode, response.json().error?.code];
const pemula = async (store: Store) => h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula', trialEndsAt: null }).where(eq(h.s.subscriptions.storeId, store.storeId));

describe('the ingredient flag', () => {
  it('needs no price, forces stock tracking on, and shows on the product', async () => {
    const A = await h.store(`resep-${++n}`);
    const created = await make(A, { kind: 'timbang', unit: 'kg', isIngredient: true, price: undefined });
    expect(created).toMatchObject({ isIngredient: true, tracksStock: true, recipeCount: 0 });
  });
  it('refuses tobacco', async () => {
    const A = await h.store(`resep-${++n}`);
    const categories = (await h.request('GET', U(A, '/categories'), A.cookie)).json().items as { id: string; isTobacco: boolean }[];
    const response = await h.request('POST', U(A, '/products'), A.cookie, {
      name: 'Rokok', kind: 'kemasan', unit: 'bungkus', price: 25_000, isIngredient: true, categoryId: categories.find((c) => c.isTobacco)!.id,
    });
    expect(code(response)).toEqual([409, 'bahan_bertembakau']);
  });
  it('cannot be switched on for a menu that has a recipe, nor off for an ingredient a recipe uses', async () => {
    const A = await h.store(`resep-${++n}`);
    const egg = await rice(A);
    const menu = await make(A, {});
    expect((await recipe(A, menu.id, [{ ingredientId: egg.id, quantity: '0.1' }])).statusCode).toBe(200);
    expect(code(await h.request('PATCH', U(A, `/products/${menu.id}`), A.cookie, { isIngredient: true }))).toEqual([409, 'bahan_punya_resep']);
    expect(code(await h.request('PATCH', U(A, `/products/${egg.id}`), A.cookie, { isIngredient: false }))).toEqual([409, 'bahan_dipakai_resep']);
    expect(code(await h.request('PATCH', U(A, `/products/${menu.id}`), A.cookie, { tracksStock: true }))).toEqual([409, 'menu_punya_resep']);
  });
});

describe('the product limit of Pemula', () => {
  it('counts what is sold, not the ingredients', async () => {
    const A = await h.store(`resep-${++n}`);
    await pemula(A);
    await h.t.owner.db.insert(h.s.products).values(Array.from({ length: 98 }, (_, i) => ({ storeId: A.storeId, name: `Isi ${i}`, kind: 'satuan' as const, unit: 'pcs' })));
    for (let i = 0; i < 3; i += 1) await rice(A);
    await make(A, {}); // the store already holds Tomat: 98 + Tomat + this = 100: the three ingredients were not counted
    expect(code(await h.request('POST', U(A, '/products'), A.cookie, { name: 'Ke-101', kind: 'satuan', unit: 'pcs', price: 1000 }))).toEqual([403, 'batas_paket']);
    await rice(A); // and an ingredient is accepted even though the limit is reached
  });
  it('does not count an ingredient that is switched on again either', async () => {
    const A = await h.store(`resep-${++n}`);
    await pemula(A);
    await h.t.owner.db.insert(h.s.products).values(Array.from({ length: 100 }, (_, i) => ({ storeId: A.storeId, name: `Isi ${i}`, kind: 'satuan' as const, unit: 'pcs' })));
    const flour = await rice(A);
    await h.request('PATCH', U(A, `/products/${flour.id}`), A.cookie, { isActive: false });
    expect((await h.request('PATCH', U(A, `/products/${flour.id}`), A.cookie, { isActive: true })).statusCode).toBe(200);
  });
});

describe('the list and what a buyer or the Kasir may see', () => {
  it('filters by type, and a plain list keeps everything', async () => {
    const A = await h.store(`resep-${++n}`);
    const flour = await rice(A);
    const menu = await make(A, {});
    const ids = async (type?: string) => ((await h.request('GET', U(A, `/products${type ? `?type=${type}` : ''}`), A.cookie)).json().items as Product[]).map((p) => p.id);
    expect(await ids('sale')).toContain(menu.id);
    expect(await ids('sale')).not.toContain(flour.id);
    expect(await ids('ingredient')).toEqual([flour.id]);
    expect(await ids()).toEqual(expect.arrayContaining([menu.id, flour.id]));
  });
  it('keeps an ingredient out of the shop window, and refuses it in an online order and at the Kasir', async () => {
    const slug = `resep-${++n}`;
    const A = await h.store(slug);
    const flour = await rice(A);
    await h.request('PUT', U(A, '/daily-prices'), A.cookie, { items: [{ productId: flour.id, price: 9_000 }] });
    const window = await h.request('GET', `/v1/stores/${slug}/products`, '');
    expect(JSON.stringify(window.json())).not.toContain(flour.id);
    const sale = await h.request('POST', U(A, '/pos-sales'), A.cookie, { items: [{ productId: flour.id, unitId: flour.units[0]!.id, quantity: '1' }], paymentChannel: 'tunai' }, { 'idempotency-key': crypto.randomUUID() });
    expect(code(sale)).toEqual([400, 'barang_tidak_tersedia']);
  });
});

describe('PUT and GET recipe', () => {
  it('replaces the whole recipe and shows amounts, cost and the estimate', async () => {
    const A = await h.store(`resep-${++n}`);
    const flour = await rice(A);
    const sugar = await rice(A);
    await h.t.owner.db.insert(h.s.stockMovements).values([
      { storeId: A.storeId, productId: flour.id, kind: 'masuk', quantity: '10', value: 100_000 },
    ]);
    const menu = await make(A, {});
    const saved = await recipe(A, menu.id, [{ ingredientId: flour.id, quantity: '0.2' }, { ingredientId: sugar.id, quantity: '0.05' }]);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ estimatedCost: null }); // sugar was never bought
    expect(saved.json().items.find((i: { ingredientId: string }) => i.ingredientId === flour.id)).toMatchObject({ quantity: '0.2', cost: 2_000, unit: 'kg' });
    const again = await recipe(A, menu.id, [{ ingredientId: flour.id, quantity: '0.2' }]);
    expect(again.json()).toMatchObject({ estimatedCost: 2_000 });
    expect((await h.request('GET', U(A, `/products/${menu.id}/recipe`), A.cookie)).json().items).toHaveLength(1);
    expect((await h.request('GET', U(A, '/products'), A.cookie)).json().items.find((p: Product) => p.id === menu.id).recipeCount).toBe(1);
    expect((await recipe(A, menu.id, [])).json().items).toEqual([]);
  });
  it('refuses what is not a recipe', async () => {
    const A = await h.store(`resep-${++n}`);
    const flour = await rice(A);
    const other = await make(A, {});
    const tracked = await make(A, { kind: 'kemasan', unit: 'pcs' });
    expect(code(await recipe(A, other.id, [{ ingredientId: other.id, quantity: '1' }]))).toEqual([409, 'bukan_bahan']);
    expect(code(await recipe(A, tracked.id, [{ ingredientId: flour.id, quantity: '1' }]))).toEqual([409, 'menu_lacak_stok']);
    expect(code(await recipe(A, flour.id, [{ ingredientId: flour.id, quantity: '1' }]))).toEqual([409, 'menu_bahan_baku']);
    expect(code(await recipe(A, other.id, [{ ingredientId: crypto.randomUUID(), quantity: '1' }]))).toEqual([404, 'bahan_tidak_ada']);
    expect(code(await recipe(A, crypto.randomUUID(), []))).toEqual([404, 'produk_tidak_ada']);
  });
  it('keeps to its own stall and to those who may change products', async () => {
    const A = await h.store(`resep-${++n}`);
    const B = await h.store(`resep-${++n}`);
    const flourB = await rice(B);
    const menu = await make(A, {});
    expect(code(await recipe(A, menu.id, [{ ingredientId: flourB.id, quantity: '1' }]))).toEqual([404, 'bahan_tidak_ada']);
    expect((await h.request('GET', U(B, `/products/${menu.id}/recipe`), B.cookie)).statusCode).toBe(404);
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await recipe(A, menu.id, [], staff.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', U(A, `/products/${menu.id}/recipe`), staff.cookie)).statusCode).toBe(200);
  });
});

/** C11 + T15: the public store page and catalogue. No stock figures, no cost, no tobacco. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let closed: typeof A;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
const ids: Record<string, string> = {};

type Item = { id: string; name: string; kind: string; priceDate: string | null; categoryId: string | null;
  units: { id: string; name: string; content: string; isBase: boolean; price: number; available: boolean;
    wholesale: { price: number; minQuantity: string } | null }[] };

const get = (url: string, cookie?: string) => h.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
const catalog = async (query = '', cookie?: string) => {
  const response = await get(`/v1/stores/katalog-umum/products${query}`, cookie);
  expect(response.statusCode).toBe(200);
  return response.json() as { categories: { id: string; name: string }[]; items: Item[]; nextCursor: string | null };
};
const item = (list: Item[], name: string) => list.find((i) => i.name === name);

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('katalog-umum');
  closed = await h.store('toko-tutup');
  await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
  await h.t.owner.db.update(h.s.stores).set({ status: 'nonaktif' }).where(eq(h.s.stores.id, closed.storeId));
  await h.t.owner.db.update(h.s.stores).set({ stall: 'Los B-12', openingHours: { open: '05:00', close: '12:00', days: [1, 2, 3, 4, 5, 6] } })
    .where(eq(h.s.stores.id, A.storeId));

  const categories = (await h.request('GET', `${M(A.storeId)}/categories`, A.cookie)).json().items as { id: string; name: string }[];
  const category = (name: string) => categories.find((c) => c.name === name)!.id;
  const create = async (body: object) => {
    const response = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, body);
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    return response.json() as { id: string; units: { id: string; name: string }[] };
  };
  const noodles = await create({
    name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '30', categoryId: category('Mie instan & makanan kering'),
    units: [{ name: 'dus', content: '40', price: 120000 }], wholesale: { price: 3300, minQuantity: '10' },
  });
  ids.noodles = noodles.id;
  ids.noodlesBox = noodles.units.find((u) => u.name === 'dus')!.id;
  ids.rice = (await create({ name: 'Beras curah', kind: 'timbang', unit: 'kg', price: 13000, categoryId: category('Sembako & curah') })).id;
  ids.soap = (await create({ name: 'Sabun batang', kind: 'kemasan', unit: 'pcs', price: 4000, initialStock: '5' })).id;
  ids.hidden = (await create({ name: 'Barang lama', kind: 'kemasan', unit: 'pcs', price: 1000 })).id;
  await h.request('PATCH', `${M(A.storeId)}/products/${ids.hidden}`, A.cookie, { isActive: false });
  ids.empty = (await create({ name: 'Sabun cair', kind: 'kemasan', unit: 'pcs', price: 9000, initialStock: '3' })).id;
  await h.request('PATCH', `${M(A.storeId)}/products/${ids.empty}`, A.cookie, { inStock: false });
  ids.cigarettes = (await create({ name: 'Kretek 12', kind: 'kemasan', unit: 'bungkus', price: 25000, initialStock: '20', categoryId: category('Rokok & tembakau') })).id;
  // Tomorrow's price is already set but must not show today.
  await h.t.owner.db.insert(h.s.dailyPrices).values({ storeId: A.storeId, productId: ids.rice, date: '2026-12-08', price: 99000 });
}, 60_000);
afterAll(() => h?.close());

describe('store profile', () => {
  it('shows what a buyer needs and nothing else', async () => {
    const response = await get('/v1/stores/katalog-umum');
    expect(response.statusCode).toBe(200);
    const store = response.json();
    expect(store).toEqual({
      id: A.storeId, slug: 'katalog-umum', name: 'katalog-umum', stall: 'Los B-12', marketName: 'Pasar',
      phone: expect.any(String), openingHours: { open: '05:00', close: '12:00', days: [1, 2, 3, 4, 5, 6] },
      isAcceptingOrders: true, acceptsPrepay: true, rating: { average: null, count: 0 },
      delivery: { enabled: false, radiusKm: null, fee: 0 },
      latitude: null, longitude: null, goodsCategory: 'sayur_buah',
    });
  });

  it('shows the store\'s map point only once it delivers (the buyer\'s fee preview needs it); otherwise the point stays private', async () => {
    await h.t.owner.db.update(h.s.stores).set({ latitude: '-7.250000', longitude: '112.750000' }).where(eq(h.s.stores.id, A.storeId));
    const hidden = (await get('/v1/stores/katalog-umum')).json();
    expect(hidden.latitude).toBeNull();
    expect(hidden.longitude).toBeNull();
    await h.t.owner.db.update(h.s.stores).set({ deliveryEnabled: true, deliveryRadiusKm: '3.00' }).where(eq(h.s.stores.id, A.storeId));
    const store = (await get('/v1/stores/katalog-umum')).json();
    expect(store.latitude).toBe(-7.25);
    expect(store.longitude).toBe(112.75);
    await h.t.owner.db.update(h.s.stores).set({ latitude: null, longitude: null, deliveryEnabled: false, deliveryRadiusKm: null }).where(eq(h.s.stores.id, A.storeId));
  });

  it('a store that stopped taking online orders says so', async () => {
    await h.t.owner.db.update(h.s.stores).set({ acceptsOnlineOrders: false }).where(eq(h.s.stores.id, A.storeId));
    expect((await get('/v1/stores/katalog-umum')).json().isAcceptingOrders).toBe(false);
    await h.t.owner.db.update(h.s.stores).set({ acceptsOnlineOrders: true }).where(eq(h.s.stores.id, A.storeId));
  });

  it('shows the store\'s delivery settings publicly', async () => {
    await h.t.owner.db.update(h.s.stores).set({ deliveryEnabled: true, deliveryRadiusKm: '3.00', deliveryFee: 2000 }).where(eq(h.s.stores.id, A.storeId));
    const res = await get('/v1/stores/katalog-umum');
    expect(res.json().delivery).toEqual({ enabled: true, radiusKm: 3, fee: 2000 });
    await h.t.owner.db.update(h.s.stores).set({ deliveryEnabled: false, deliveryRadiusKm: null, deliveryFee: 0 }).where(eq(h.s.stores.id, A.storeId));
  });

  it('an inactive or unknown store is not found, even for its owner', async () => {
    for (const [url, cookie] of [
      ['/v1/stores/toko-tutup', undefined], ['/v1/stores/toko-tutup', closed.cookie], ['/v1/stores/tidak-ada', undefined],
      ['/v1/stores/toko-tutup/products', closed.cookie],
    ] as const) {
      const response = await get(url, cookie);
      expect(response.statusCode, url).toBe(404);
      expect(response.json().error.code).toBe('toko_tidak_ditemukan');
    }
  });
});

describe('catalogue', () => {
  it('prices weighed goods from the latest daily price up to today', async () => {
    const rice = item((await catalog()).items, 'Beras curah')!;
    expect(rice).toMatchObject({ kind: 'timbang', priceDate: '2026-12-07' });
    expect(rice.units).toEqual([
      { id: expect.any(String), name: 'kg', content: '1', isBase: true, price: 13000, available: true, wholesale: null },
    ]);
  });

  it('packaged goods list every active unit with its own price and wholesale offer', async () => {
    const noodles = item((await catalog()).items, 'Mi goreng')!;
    expect(noodles.priceDate).toBeNull();
    expect(noodles.units).toMatchObject([
      { name: 'pcs', isBase: true, content: '1', price: 3500, wholesale: { price: 3300, minQuantity: '10' } },
      { name: 'dus', isBase: false, content: '40', price: 120000, wholesale: null },
    ]);
  });

  it('says only yes or no about stock: 30 pieces cover a piece, not a box of 40', async () => {
    const noodles = item((await catalog()).items, 'Mi goreng')!;
    expect(noodles.units.map((u) => [u.name, u.available])).toEqual([['pcs', true], ['dus', false]]);
    expect(item((await catalog()).items, 'Sabun cair')!.units.every((u) => !u.available)).toBe(true);
  });

  it('carries no stock figure, cost or plan detail anywhere', async () => {
    const text = JSON.stringify(await catalog());
    for (const word of ['stock', 'Stock', 'value', 'cost', 'onHand', 'minimum', 'tracksStock', 'isActive', 'inStock', '"30"', 'plan']) {
      expect(text, word).not.toContain(word);
    }
  });

  it('never lists tobacco or inactive goods, not even to the owner looking at the own link', async () => {
    for (const cookie of [undefined, A.cookie]) {
      const { items, categories } = await catalog('', cookie);
      expect(items.map((i) => i.name)).not.toContain('Kretek 12');
      expect(items.map((i) => i.name)).not.toContain('Barang lama');
      expect(categories.map((c) => c.name)).not.toContain('Rokok & tembakau');
    }
  });

  it('lists only categories that have something to buy, in the store’s order', async () => {
    const { categories } = await catalog();
    // Sabun has no category; Tomat comes from the fixture's Sayur & buah.
    expect(categories.map((c) => c.name)).toEqual(['Sayur & buah', 'Sembako & curah', 'Mie instan & makanan kering']);
  });

  it('filters by category and by name, and pages', async () => {
    const { categories } = await catalog();
    const rice = categories.find((c) => c.name === 'Sembako & curah')!.id;
    expect((await catalog(`?categoryId=${rice}`)).items.map((i) => i.name)).toEqual(['Beras curah']);
    expect((await catalog('?q=sabun')).items.map((i) => i.name).sort()).toEqual(['Sabun batang', 'Sabun cair']);
    expect((await catalog('?q=100%25')).items).toEqual([]);
    const all: string[] = [];
    let cursor: string | null = '';
    for (let pages = 0; cursor !== null; pages++) {
      expect(pages).toBeLessThan(5);
      const page = await catalog(`?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      expect(page.items.length).toBeLessThanOrEqual(2);
      all.push(...page.items.map((i) => i.name));
      cursor = page.nextCursor;
    }
    expect(all.sort()).toEqual(['Beras curah', 'Mi goreng', 'Sabun batang', 'Sabun cair', 'Tomat']);
  });

  it('leaves out a product with no price yet', async () => {
    const [unpriced] = await h.t.owner.db.insert(h.s.products)
      .values({ storeId: A.storeId, name: 'Kangkung', kind: 'satuan', unit: 'ikat' }).returning();
    expect(item((await catalog('?limit=100')).items, 'Kangkung')).toBeUndefined();
    expect(unpriced).toBeDefined();
  });
});

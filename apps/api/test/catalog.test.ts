/** C09: categories, products with kinds and units, plan limits, and daily prices. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('katalog-a');
  B = await h.store('katalog-b');
});
afterAll(() => h?.close());

const setPlan = (storeId: string, plan: 'pemula' | 'pedagang', trialEndsAt: Date | null = null) =>
  h.t.owner.db.update(h.s.subscriptions).set({ plan, trialEndsAt }).where(eq(h.s.subscriptions.storeId, storeId));
const categories = async (store = A) => (await h.request('GET', `${M(store.storeId)}/categories`, store.cookie)).json().items;
const categoryId = async (name: string, store = A) =>
  (await categories(store)).find((c: { name: string }) => c.name === name).id as string;
const create = (body: object, store = A) => h.request('POST', `${M(store.storeId)}/products`, store.cookie, body);
const patch = (id: string, body: object, store = A) => h.request('PATCH', `${M(store.storeId)}/products/${id}`, store.cookie, body);
const noodles = { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500 };

describe('categories', () => {
  it('starts with the defaults, Rokok marked as tobacco', async () => {
    const list = await categories();
    expect(list).toHaveLength(15);
    expect(list.filter((c: { isTobacco: boolean }) => c.isTobacco).map((c: { name: string }) => c.name)).toEqual(['Rokok & tembakau']);
  });

  it('adds one at the end and refuses a duplicate whatever its case', async () => {
    const added = await h.request('POST', `${M(A.storeId)}/categories`, A.cookie, { name: 'Gas & galon' });
    expect(added.statusCode).toBe(201);
    expect(added.json()).toMatchObject({ name: 'Gas & galon', isTobacco: false });
    expect((await categories()).at(-1).name).toBe('Gas & galon');
    const twice = await h.request('POST', `${M(A.storeId)}/categories`, A.cookie, { name: 'GAS & GALON' });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error.code).toBe('kategori_sudah_ada');
  });

  it('renames and reorders, but only its own', async () => {
    const id = await categoryId('Sembako & curah');
    const renamed = await h.request('PATCH', `${M(A.storeId)}/categories/${id}`, A.cookie, { name: 'Telur & tahu', sortOrder: 0 });
    expect(renamed.json()).toMatchObject({ name: 'Telur & tahu', sortOrder: 0 });
    const foreign = await h.request('PATCH', `${M(B.storeId)}/categories/${id}`, B.cookie, { name: 'Curian' });
    expect(foreign.statusCode).toBe(404);
  });
});

describe('adding products', () => {
  it('weighed goods: the price becomes today’s daily price, stock is not tracked', async () => {
    const response = await create({ name: 'Cabai keriting', kind: 'timbang', unit: 'kg', price: 52000, categoryId: await categoryId('Bumbu dapur & bahan masakan') });
    expect(response.statusCode).toBe(201);
    const product = response.json();
    expect(product).toMatchObject({ kind: 'timbang', unit: 'kg', price: 52000, tracksStock: false, stock: null, isTobacco: false });
    expect(product.units).toMatchObject([{ name: 'kg', content: '1', isBase: true, price: null }]);
    const prices = await h.t.owner.db.select().from(h.s.dailyPrices).where(eq(h.s.dailyPrices.productId, product.id));
    expect(prices).toMatchObject([{ date: '2026-12-07', price: 52000 }]);
  });

  it('packaged goods: price on the product, stock tracked from the first count', async () => {
    const response = await create({ ...noodles, initialStock: '80', minStock: '10' });
    const product = response.json();
    expect(product).toMatchObject({ tracksStock: true, stock: '80', minStock: '10', price: 3500 });
    expect(product.units[0]).toMatchObject({ isBase: true, price: 3500 });
    const moves = await h.t.owner.db.select().from(h.s.stockMovements).where(eq(h.s.stockMovements.productId, product.id));
    expect(moves).toMatchObject([{ kind: 'masuk', quantity: '80.000', reason: 'Stok awal', recordedBy: A.owner.id }]);
  });

  it('extra units and wholesale prices are open to Pemula too', async () => {
    await setPlan(A.storeId, 'pemula');
    const withBox = { ...noodles, name: 'Mi kari', units: [{ name: 'dus', content: '40', price: 120000 }] };
    const withWholesale = { ...noodles, name: 'Mi soto', wholesale: { price: 3200, minQuantity: '10' } };
    expect((await create({ ...withBox, name: 'Mi kari pemula' })).statusCode).toBe(201);
    expect((await create({ ...withWholesale, name: 'Mi soto pemula' })).statusCode).toBe(201);
    await setPlan(A.storeId, 'pedagang');
    const box = await create(withBox);
    expect(box.statusCode).toBe(201);
    expect(box.json().units.map((u: { name: string; content: string }) => [u.name, u.content])).toEqual([['pcs', '1'], ['dus', '40']]);
    expect((await create(withWholesale)).json().units[0].wholesale).toEqual({ price: 3200, minQuantity: '10' });
  });

  it('cigarettes only in bungkus, slop or dus, and are flagged as tobacco', async () => {
    const rokok = await categoryId('Rokok & tembakau');
    const stick = await create({ name: 'Kretek', kind: 'kemasan', unit: 'batang', price: 2000, categoryId: rokok });
    expect(stick.statusCode).toBe(400);
    expect(stick.json().error.code).toBe('satuan_tembakau');
    const pack = await create({ name: 'Kretek', kind: 'kemasan', unit: 'bungkus', price: 30000, categoryId: rokok });
    expect(pack.json()).toMatchObject({ isTobacco: true });
  });

  it('refuses another store’s category and a barcode already used', async () => {
    const theirs = await create({ ...noodles, name: 'Salah', categoryId: await categoryId('Sembako & curah', B) });
    expect(theirs.statusCode).toBe(400);
    expect(theirs.json().error.code).toBe('kategori_tidak_ada');
    expect((await create({ ...noodles, name: 'Kopi', barcode: '8991002101111' })).statusCode).toBe(201);
    const again = await create({ ...noodles, name: 'Kopi lain', barcode: '8991002101111' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('barcode_dipakai');
  });
});

describe('the Pemula limit of 100 active products', () => {
  let C: typeof A;
  beforeAll(async () => {
    C = await h.store('batas-c');
    await setPlan(C.storeId, 'pemula');
    const rows = Array.from({ length: 98 }, (_, i) => ({ storeId: C.storeId, name: `Barang ${i}`, kind: 'satuan' as const, unit: 'buah' }));
    await h.t.owner.db.insert(h.s.products).values(rows);
  });
  const active = async () => (await h.t.owner.db.select().from(h.s.products)
    .where(and(eq(h.s.products.storeId, C.storeId), eq(h.s.products.isActive, true)))).length;

  it('lets only one of several simultaneous additions take the last place', async () => {
    expect(await active()).toBe(99);
    const results = await Promise.all([1, 2, 3].map((i) => create({ ...noodles, name: `Rebutan ${i}` }, C)));
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 403, 403]);
    expect(results.find((r) => r.statusCode === 403)!.json().error).toMatchObject({ code: 'batas_paket' });
    expect(await active()).toBe(100);
  });

  it('counts only active products, so switching one off makes room, and switching it back on does not', async () => {
    const [first] = await h.t.owner.db.select().from(h.s.products).where(eq(h.s.products.storeId, C.storeId)).limit(1);
    expect((await patch(first!.id, { isActive: false }, C)).statusCode).toBe(200);
    expect((await create({ ...noodles, name: 'Pengganti' }, C)).statusCode).toBe(201);
    const back = await patch(first!.id, { isActive: true }, C);
    expect(back.statusCode).toBe(403);
    expect(back.json().error.code).toBe('batas_paket');
  });

  it('does not apply during the trial', async () => {
    await setPlan(C.storeId, 'pemula', new Date('2027-01-01'));
    expect((await create({ ...noodles, name: 'Uji coba' }, C)).statusCode).toBe(201);
  });

  it('applies to a paid store whose period ended more than ten days ago, and not before (W-07d, stage 2)', async () => {
    const days = (n: number) => new Date(h.clock.now.getTime() - n * 86_400_000);
    const lapse = (periodEndsAt: Date | null) => h.t.owner.db.update(h.s.subscriptions)
      .set({ plan: 'pedagang', trialEndsAt: null, currentPeriodEndsAt: periodEndsAt }).where(eq(h.s.subscriptions.storeId, C.storeId));
    await lapse(days(11));
    const refused = await create({ ...noodles, name: 'Terlambat' }, C);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('batas_paket');
    await lapse(days(5)); // inside the grace: still Pedagang, no limit
    expect((await create({ ...noodles, name: 'Masih masa tenggang' }, C)).statusCode).toBe(201);
    // The same clock decides the fields that depend on the body (extra units are a paid feature).
    const withBox = { ...noodles, name: 'Dus lagi', units: [{ name: 'dus', content: '40', price: 120000 }] };
    expect((await create(withBox, C)).statusCode).toBe(201);
    await lapse(days(11));
    // Units are no longer a paid feature: a lapsed store only meets the product limit.
    expect((await create({ ...withBox, name: 'Dus terlambat' }, C)).json().error.code).toBe('batas_paket');
    await lapse(null); // a plan given by hand has no end
    expect((await create({ ...noodles, name: 'Tanpa batas' }, C)).statusCode).toBe(201);
  });
});

describe('changing products', () => {
  it('moves the price to where the new kind keeps it', async () => {
    const id = (await create({ name: 'Beras', kind: 'timbang', unit: 'kg', price: 14000 })).json().id;
    const packed = await patch(id, { kind: 'kemasan', price: 15000 });
    expect(packed.json()).toMatchObject({ kind: 'kemasan', tracksStock: true, price: 15000 });
    expect(packed.json().units[0].price).toBe(15000);
    const back = await patch(id, { kind: 'satuan', price: 16000, tracksStock: false });
    expect(back.json()).toMatchObject({ kind: 'satuan', price: 16000, tracksStock: false });
    expect(back.json().units[0].price).toBeNull();
  });

  it('updates today’s daily price when only the price changes', async () => {
    const id = (await create({ name: 'Tomat ceri', kind: 'timbang', unit: 'kg', price: 20000 })).json().id;
    expect((await patch(id, { price: 22000 })).json().price).toBe(22000);
    const prices = await h.t.owner.db.select().from(h.s.dailyPrices).where(eq(h.s.dailyPrices.productId, id));
    expect(prices).toMatchObject([{ date: '2026-12-07', price: 22000 }]);
  });

  it('adds, edits and switches off units; adding and switching off work on any plan', async () => {
    await setPlan(A.storeId, 'pedagang');
    const product = (await create({ ...noodles, name: 'Sabun', units: [{ name: 'lusin', content: '12', price: 40000 }] })).json();
    const dozen = product.units.find((u: { name: string }) => u.name === 'lusin');
    const edited = await patch(product.id, { units: [{ id: dozen.id, name: 'lusin', content: '12', price: 39000 }, { name: 'dus', content: '48', price: 150000 }] });
    expect(edited.json().units.map((u: { name: string; price: number }) => [u.name, u.price])).toEqual([['pcs', 3500], ['lusin', 39000], ['dus', 150000]]);

    await setPlan(A.storeId, 'pemula');
    const growing = await patch(product.id, { units: [{ name: 'karton', content: '96', price: 290000 }] });
    expect(growing.statusCode).toBe(200);
    const off = await patch(product.id, { units: [{ id: dozen.id, name: 'lusin', content: '12', price: 39000, isActive: false }] });
    expect(off.statusCode).toBe(200);
    expect(off.json().units.find((u: { name: string }) => u.name === 'lusin').isActive).toBe(false);
    await setPlan(A.storeId, 'pedagang');
  });

  it('refuses the base unit and units of other products', async () => {
    const one = (await create({ ...noodles, name: 'Teh' })).json();
    const two = (await create({ ...noodles, name: 'Gula', units: [{ name: 'pak', content: '10', price: 30000 }] })).json();
    const base = await patch(one.id, { units: [{ id: one.units[0].id, name: 'pcs', content: '2', price: 1 }] });
    expect(base.json().error.code).toBe('satuan_dasar');
    const foreign = await patch(one.id, { units: [{ id: two.units[1].id, name: 'pak', content: '10', price: 1 }] });
    expect(foreign.statusCode).toBe(404);
    expect(foreign.json().error.code).toBe('satuan_tidak_ada');
  });

  it('cannot reach another store’s product', async () => {
    const response = await patch(B.productId, { name: 'Dicuri' });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('produk_tidak_ada');
  });

  it('packaged goods cannot stop tracking stock', async () => {
    const id = (await create({ ...noodles, name: 'Kecap' })).json().id;
    const response = await patch(id, { tracksStock: false });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('kemasan_lacak_stok');
  });
});

describe('listing products', () => {
  it('filters by name, category and barcode, and pages', async () => {
    const list = (query: string) => h.request('GET', `${M(A.storeId)}/products?${query}`, A.cookie);
    expect((await list('q=kopi')).json().items.map((p: { name: string }) => p.name)).toEqual(['Kopi']);
    expect((await list('barcode=8991002101111')).json().items).toHaveLength(1);
    const spices = (await list(`categoryId=${await categoryId('Bumbu dapur & bahan masakan')}`)).json().items;
    expect(spices.map((p: { name: string }) => p.name)).toEqual(['Cabai keriting']);

    const first = (await list('limit=3')).json();
    expect(first.items).toHaveLength(3);
    const second = (await list(`limit=3&cursor=${first.nextCursor}`)).json();
    expect(second.items.map((p: { id: string }) => p.id)).not.toContain(first.items[0].id);
  });

  it('never shows another store’s products', async () => {
    const items = (await h.request('GET', `${M(A.storeId)}/products?limit=100`, A.cookie)).json().items;
    expect(items.map((p: { id: string }) => p.id)).not.toContain(B.productId);
  });
});

describe('daily prices', () => {
  const read = (store = A) => h.request('GET', `${M(store.storeId)}/daily-prices`, store.cookie);
  const save = (items: object[], store = A) => h.request('PUT', `${M(store.storeId)}/daily-prices`, store.cookie, { items });

  it('lists weighed and counted goods only, with yesterday’s price carried over', async () => {
    await h.t.owner.db.insert(h.s.dailyPrices).values({ storeId: B.storeId, productId: B.productId, date: '2026-12-06', price: 13000 });
    await h.t.owner.db.delete(h.s.dailyPrices).where(and(eq(h.s.dailyPrices.productId, B.productId), eq(h.s.dailyPrices.date, '2026-12-07')));
    h.clock.now = new Date('2026-12-08T03:00:00Z');
    const body = (await read(B)).json();
    expect(body.date).toBe('2026-12-08');
    expect(body.items).toEqual([{ productId: B.productId, name: 'Tomat', unit: 'kg', price: 13000, previousPrice: 13000, checkedToday: false }]);

    const saved = await save([{ productId: B.productId, price: 13000 }], B);
    expect(saved.json().items[0]).toMatchObject({ price: 13000, checkedToday: true, previousPrice: 13000 });
    const raised = await save([{ productId: B.productId, price: 15000 }], B);
    expect(raised.json().items[0]).toMatchObject({ price: 15000, previousPrice: 13000 });
    h.clock.now = new Date('2026-12-07T05:00:00Z');
  });

  it('refuses packaged goods and products of other stores, all or nothing', async () => {
    const packed = (await create({ ...noodles, name: 'Susu' })).json().id;
    for (const productId of [packed, B.productId]) {
      const response = await save([{ productId: A.productId, price: 15000 }, { productId, price: 1000 }]);
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('bukan_harga_harian');
    }
    const [today] = await h.t.owner.db.select().from(h.s.dailyPrices)
      .where(and(eq(h.s.dailyPrices.productId, A.productId), eq(h.s.dailyPrices.date, '2026-12-07')));
    expect(today!.price).toBe(14000);
  });

  it('“today” follows the store’s time zone', async () => {
    h.clock.now = new Date('2026-12-07T16:30:00Z');
    expect((await read(A)).json().date).toBe('2026-12-07');
    await h.t.owner.db.update(h.s.stores).set({ timezone: 'Asia/Jayapura' }).where(eq(h.s.stores.id, A.storeId));
    expect((await read(A)).json().date).toBe('2026-12-08');
    await h.t.owner.db.update(h.s.stores).set({ timezone: 'Asia/Jakarta' }).where(eq(h.s.stores.id, A.storeId));
    h.clock.now = new Date('2026-12-07T05:00:00Z');
  });

  it('staff need produk.ubah to save, not to read', async () => {
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await h.request('GET', `${M(A.storeId)}/daily-prices`, staff.cookie)).statusCode).toBe(200);
    expect((await h.request('PUT', `${M(A.storeId)}/daily-prices`, staff.cookie, { items: [{ productId: A.productId, price: 1 }] })).statusCode).toBe(403);
    const allowed = await h.member(A.storeId, 'karyawan', { 'produk.ubah': true });
    expect((await h.request('PUT', `${M(A.storeId)}/daily-prices`, allowed.cookie, { items: [{ productId: A.productId, price: 14500 }] })).statusCode).toBe(200);
  });
});

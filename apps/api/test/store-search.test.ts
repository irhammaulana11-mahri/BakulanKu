/** "Cari lapak": the public search of stalls by name, market and what they sell. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
let siti: Awaited<ReturnType<Harness['store']>>;
let budi: Awaited<ReturnType<Harness['store']>>;
const find = (query: string) => h.app.inject({ method: 'GET', url: `/v1/search/stores${query}` });
const names = async (query: string) => ((await find(query)).json().items as { name: string }[]).map((i) => i.name);
const rename = (store: { storeId: string }, name: string, extra: object = {}) =>
  h.t.owner.db.update(h.s.stores).set({ name, ...extra }).where(eq(h.s.stores.id, store.storeId));

beforeAll(async () => {
  h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  siti = await h.store('cari-siti');
  budi = await h.store('cari-budi');
  await rename(siti, 'Sayur Segar Bu Siti', { stall: 'B-12', openingHours: { open: '05:00', close: '12:00', days: [1, 2, 3, 4, 5, 6, 7] } });
  await rename(budi, 'Warung Pak Budi');
}, 60_000);
afterAll(() => h?.close());

describe('finding a stall', () => {
  it('finds it by the words of its name, in any case, and by a typo', async () => {
    expect(await names('?q=bu%20siti')).toEqual(['Sayur Segar Bu Siti']);
    expect(await names('?q=SAYUR')).toContain('Sayur Segar Bu Siti');
    expect(await names('?q=sayur%20segar%20bu%20sitti')).toContain('Sayur Segar Bu Siti');
  });

  it('finds it by the market and by what it sells, and lists the ones that have products only', async () => {
    expect(await names('?q=sayur%20%26%20buah')).toEqual(expect.arrayContaining(['Sayur Segar Bu Siti', 'Warung Pak Budi']));
    const first = (await find('?q=bu%20siti')).json().items[0];
    expect(first).toMatchObject({ slug: 'cari-siti', stall: 'B-12', isAcceptingOrders: true, categories: ['Sayur & buah'] });
    expect(first.marketName).toBeTruthy();
  });

  it('shows whether it is open now from its hours, and nothing when it has none', async () => {
    // The harness clock is 05:00 UTC, which is 12:00 in Jakarta: closed at 12:00 sharp.
    expect((await find('?q=siti')).json().items[0].isOpen).toBe(false);
    h.clock.now = new Date('2026-12-07T01:00:00Z');
    expect((await find('?q=siti')).json().items[0].isOpen).toBe(true);
    expect((await find('?q=budi')).json().items[0].isOpen).toBeNull();
  });

  it('gives nothing private and never names a tobacco category', async () => {
    // The point on the map is public by decision of the owner (14 Des 2026); the phone number and money never are.
    const item = (await find('?q=budi')).json().items[0];
    expect(Object.keys(item).sort()).toEqual(['categories', 'city', 'delivery', 'isAcceptingOrders', 'isOpen', 'latitude', 'longitude', 'marketName', 'name', 'rating', 'slug', 'stall']);
    const tobacco = (await h.t.owner.db.select().from(h.s.categories).where(eq(h.s.categories.storeId, budi.storeId)))
      .find((c) => c.tobacco)!;
    await h.t.owner.db.insert(h.s.products).values({ storeId: budi.storeId, name: 'Kretek', kind: 'kemasan', categoryId: tobacco.id, unit: 'bungkus', tobacco: true, tracksStock: true });
    expect((await find('?q=budi')).json().items[0].categories).not.toContain(tobacco.name);
    expect(await names(`?q=${encodeURIComponent('rokok')}`)).not.toContain('Warung Pak Budi');
  });

  it('shows a stall\'s delivery settings in the search results', async () => {
    await rename(budi, 'Warung Pak Budi', { deliveryEnabled: true, deliveryRadiusKm: '3.00', deliveryFee: 2000 });
    expect((await find('?q=budi')).json().items[0].delivery).toEqual({ enabled: true, radiusKm: 3, fee: 2000 });
    await rename(budi, 'Warung Pak Budi', { deliveryEnabled: false, deliveryRadiusKm: null, deliveryFee: 0 });
  });

  it('leaves out a stall that turned it off, or is not active, but its link still opens', async () => {
    await h.t.owner.db.update(h.s.stores).set({ searchable: false }).where(eq(h.s.stores.id, budi.storeId));
    expect(await names('?q=budi')).toEqual([]);
    expect((await h.app.inject({ method: 'GET', url: '/v1/stores/cari-budi' })).statusCode).toBe(200);
    await h.t.owner.db.update(h.s.stores).set({ searchable: true, status: 'nonaktif' }).where(eq(h.s.stores.id, budi.storeId));
    expect(await names('?q=budi')).toEqual([]);
    await h.t.owner.db.update(h.s.stores).set({ status: 'aktif' }).where(eq(h.s.stores.id, budi.storeId));
    expect(await names('?q=budi')).toEqual(['Warung Pak Budi']);
  });

  it('filters by market, pages, and treats % and _ as plain letters', async () => {
    const market = (await h.t.owner.db.select().from(h.s.markets).where(eq(h.s.markets.name, 'Pasar')))[0]!;
    expect((await names(`?marketId=${market.id}`)).length).toBeGreaterThanOrEqual(2);
    expect(await names(`?marketId=${crypto.randomUUID()}`)).toEqual([]);
    expect(await names('?q=%25')).toEqual([]);
    expect((await find('')).json().nextCursor).toBeNull();
  });

  it('the owner turns it off in the settings', async () => {
    const off = await h.request('PATCH', `/v1/merchant/stores/${siti.storeId}/settings`, siti.cookie, { searchable: false });
    expect(off.json().searchable).toBe(false);
    expect(await names('?q=siti')).toEqual([]);
    await h.request('PATCH', `/v1/merchant/stores/${siti.storeId}/settings`, siti.cookie, { searchable: true });
    expect(await names('?q=siti')).toEqual(['Sayur Segar Bu Siti']);
  });
});

describe('the order of the list', () => {
  const hours = (days: number[], open = '00:00', close = '23:59') => ({ open, close, days });
  const all = [1, 2, 3, 4, 5, 6, 7];

  it('puts the stalls open now first, then the ones without hours, then the closed ones, and each group by name', async () => {
    const stores = [await h.store('urut-a'), await h.store('urut-b'), await h.store('urut-c'), await h.store('urut-d')];
    await rename(stores[0]!, 'Urut Aa Tutup', { openingHours: hours([]) });
    await rename(stores[1]!, 'Urut Bb Tanpa Jam', { openingHours: null });
    await rename(stores[2]!, 'Urut Cc Buka', { openingHours: hours(all) });
    await rename(stores[3]!, 'Urut Dd Buka Hari Ini', { openingHours: hours(all, '00:00', '23:59') });
    expect(await names('?q=urut')).toEqual(['Urut Cc Buka', 'Urut Dd Buka Hari Ini', 'Urut Bb Tanpa Jam', 'Urut Aa Tutup']);
  });

  it('follows the hours of the stall’s own time zone and the end of its day: closing time itself is closed', async () => {
    const [stall] = await Promise.all([h.store('urut-zona')]);
    await rename(stall, 'Zona Satu', { openingHours: hours(all, '00:00', '00:01') });
    const early = await h.t.owner.db.execute<{ buka: boolean }>(
      sql`select (select count(*) from cari_lapak('zona satu', null, 5, 0, '2026-12-07T17:00:30Z'::timestamptz) where jam_buka is not null) > 0 as buka`);
    expect(early.rows[0]!.buka).toBe(true);
    const order = async (at: string) => (await h.t.owner.db.execute<{ nama: string }>(
      sql`select nama from cari_lapak('zona', null, 5, 0, ${at}::timestamptz)`)).rows.map((r) => r.nama);
    expect(await order('2026-12-07T17:00:30Z')).toEqual(['Zona Satu']);
    // At 00:00:30 in WIB both are open and go by name; at 00:01:30 the first has closed and goes last.
    const other = await h.store('urut-zona-dua');
    await rename(other, 'Zona Dua', { openingHours: hours(all, '00:00', '23:59') });
    expect(await order('2026-12-07T17:00:30Z')).toEqual(['Zona Dua', 'Zona Satu']);
    expect(await order('2026-12-07T17:01:30Z')).toEqual(['Zona Dua', 'Zona Satu']);
  });

  it('keeps a name that holds the typed word before one that is only open', async () => {
    const a = await h.store('urut-nama');
    const b = await h.store('urut-lain');
    await rename(a, 'Gula Merah Tutup', { openingHours: hours([]) });
    await rename(b, 'Toko Sembako Lain', { openingHours: hours(all), stall: 'gula' });
    expect((await names('?q=gula'))[0]).toBe('Gula Merah Tutup');
  });
});

describe('stalls within a distance of the buyer', () => {
  // One hundredth of a degree of latitude is about 1.1 km.
  const here = 'latitude=-6.200&longitude=106.800';
  const near = async (km: number, extra = '') => (await names(`?${here}&radiusKm=${km}${extra}`)).filter((n) => n.startsWith('Radius'));

  beforeAll(async () => {
    const at = async (slug: string, name: string, latitude: string | null) =>
      rename(await h.store(slug), name, { latitude, longitude: latitude === null ? null : '106.800000' });
    await at('radius-dekat', 'Radius Dekat', '-6.210000');
    await at('radius-sedang', 'Radius Sedang', '-6.230000');
    await at('radius-jauh', 'Radius Jauh', '-6.350000');
    await at('radius-tanpa', 'Radius Tanpa Titik', null);
  });

  it('keeps only the stalls inside the radius, and leaves out the ones with no point', async () => {
    expect(await near(2)).toEqual(['Radius Dekat']);
    expect((await near(4)).sort()).toEqual(['Radius Dekat', 'Radius Sedang']);
    expect((await near(20)).sort()).toEqual(['Radius Dekat', 'Radius Jauh', 'Radius Sedang']);
  });

  it('shows every stall when the buyer\'s point or the radius is missing', async () => {
    expect(await names('?q=radius')).toHaveLength(4);
    expect(await names('?q=radius&radiusKm=2')).toHaveLength(4);
    expect(await names(`?q=radius&${here}`)).toHaveLength(4);
  });

  it('refuses a point that is not on earth and a radius beyond the slider', async () => {
    expect((await find('?latitude=91&longitude=106.8&radiusKm=2')).statusCode).toBe(400);
    expect((await find(`?${here}&radiusKm=21`)).statusCode).toBe(400);
    expect((await find(`?${here}&radiusKm=0`)).statusCode).toBe(400);
  });
});

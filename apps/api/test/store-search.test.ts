/** "Cari lapak": the public search of stalls by name, market and what they sell. */
import { eq } from 'drizzle-orm';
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
    expect(Object.keys(item).sort()).toEqual(['categories', 'city', 'isAcceptingOrders', 'isOpen', 'latitude', 'longitude', 'marketName', 'name', 'slug', 'stall']);
    const tobacco = (await h.t.owner.db.select().from(h.s.categories).where(eq(h.s.categories.storeId, budi.storeId)))
      .find((c) => c.tobacco)!;
    await h.t.owner.db.insert(h.s.products).values({ storeId: budi.storeId, name: 'Kretek', kind: 'kemasan', categoryId: tobacco.id, unit: 'bungkus', tobacco: true, tracksStock: true });
    expect((await find('?q=budi')).json().items[0].categories).not.toContain(tobacco.name);
    expect(await names(`?q=${encodeURIComponent('rokok')}`)).not.toContain('Warung Pak Budi');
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
    const market = (await h.t.owner.db.select().from(h.s.markets))[0]!;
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

/** Best sellers: what sold most, what brought in most, what earned most, over a period of the store's own days. Never guesses a cost. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: Store, query = '') => `/v1/merchant/stores/${store.storeId}/reports/best-sellers${query}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); }, 60_000);
afterAll(() => h?.close());

async function fresh(plan: 'pemula' | 'pedagang' = 'pemula') {
  const store = await h.store(`terlaris-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const product = async (store: Store, name: string, unit = 'pcs') => {
  const [row] = await db().insert(h.s.products).values({ storeId: store.storeId, name, kind: 'kemasan', unit, tracksStock: true }).returning();
  return row!;
};
/** A selling unit holding 12 base units; the database copies its content onto the order line. */
const dus = async (store: Store, target: { id: string }) => {
  const [row] = await db().insert(h.s.productUnits).values({ storeId: store.storeId, productId: target.id, name: 'dus', content: '12', price: 36_000 }).returning();
  return row!.id;
};
type Line = { product?: { id: string }; name: string; quantity: string; unitId?: string; unit?: string; subtotal: number; cost?: number | null };
/** A finished order at `completedAt`. `cost: undefined` means no cost row at all. */
async function sold(store: Store, completedAt: string, lines: Line[], over: { source?: 'web' | 'kasir'; status?: 'selesai' | 'dibatalkan' } = {}) {
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0);
  const [order] = await db().insert(h.s.orders).values({
    storeId: store.storeId, buyerName: 'Pembeli', buyerPhone: '+6281200000000', source: over.source ?? 'kasir', status: over.status ?? 'selesai',
    estimatedTotal: total, finalTotal: total, completedAt: new Date(completedAt), trackingTokenHash: crypto.randomUUID(),
  }).returning();
  for (const line of lines) {
    const [item] = await db().insert(h.s.orderItems).values({
      orderId: order!.id, storeId: store.storeId, productId: line.product?.id, productName: line.name, unit: line.unit ?? 'pcs',
      requestedQuantity: line.quantity, finalQuantity: line.quantity, unitId: line.unitId,
      unitPrice: line.subtotal, estimatedSubtotal: line.subtotal, finalSubtotal: line.subtotal,
    }).returning();
    if (line.cost !== undefined) await db().insert(h.s.orderItemCosts).values({ orderItemId: item!.id, storeId: store.storeId, cost: line.cost });
  }
}
const get = async (store: Store, query = '') => {
  const response = await h.request('GET', U(store, query), store.cookie);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as { items: { name: string; unit: string; quantity: string; sales: number; cost: number | null; profit: number | null }[]; totalSales: number; from: string; to: string };
};
const DAY = '2026-12-10T05:00:00Z';
const RANGE = 'from=2026-12-01&to=2026-12-31';

describe('best sellers', () => {
  it('ranks by quantity by default, adds the lines of one product, and counts in the base unit', async () => {
    const store = await fresh();
    const rice = await product(store, 'Beras', 'kg');
    const tea = await product(store, 'Teh', 'pcs');
    // 2 sold singly, then a dus of 12: the product sold 14 pcs in all.
    await sold(store, DAY, [{ product: tea, name: 'Teh', quantity: '2', subtotal: 6_000, cost: 4_000 }]);
    await sold(store, DAY, [{ product: tea, name: 'Teh', quantity: '1', unitId: await dus(store, tea), unit: 'dus', subtotal: 36_000, cost: 24_000 }, { product: rice, name: 'Beras', quantity: '5', unit: 'kg', subtotal: 70_000, cost: 60_000 }]);
    const report = await get(store, `?${RANGE}`);
    expect(report.items.map((i) => i.name)).toEqual(['Teh', 'Beras']);
    expect(report.items[0]).toMatchObject({ unit: 'pcs', quantity: '14', sales: 42_000, cost: 28_000, profit: 14_000 });
    expect(report.items[1]).toMatchObject({ unit: 'kg', quantity: '5', sales: 70_000 });
    expect(report.totalSales).toBe(112_000);
  });

  it('can rank by sales or by profit, and puts a product with an unknown cost last by profit with no profit shown', async () => {
    const store = await fresh();
    const a = await product(store, 'A'), b = await product(store, 'B'), c = await product(store, 'C');
    await sold(store, DAY, [
      { product: a, name: 'A', quantity: '10', subtotal: 10_000, cost: 9_000 },
      { product: b, name: 'B', quantity: '1', subtotal: 50_000, cost: 10_000 },
      { product: c, name: 'C', quantity: '3', subtotal: 90_000 },
    ]);
    expect((await get(store, `?${RANGE}&sort=sales`)).items.map((i) => i.name)).toEqual(['C', 'B', 'A']);
    const byProfit = await get(store, `?${RANGE}&sort=profit`);
    expect(byProfit.items.map((i) => i.name)).toEqual(['B', 'A', 'C']);
    expect(byProfit.items[2]).toMatchObject({ cost: null, profit: null });
  });

  it('does not make a cost out of the known lines when one line of the product has none', async () => {
    const store = await fresh();
    const a = await product(store, 'A');
    await sold(store, DAY, [{ product: a, name: 'A', quantity: '1', subtotal: 5_000, cost: 3_000 }]);
    await sold(store, DAY, [{ product: a, name: 'A', quantity: '1', subtotal: 5_000, cost: null }]);
    expect((await get(store, `?${RANGE}`)).items[0]).toMatchObject({ quantity: '2', sales: 10_000, cost: null, profit: null });
  });

  it('leaves out cancelled orders, other days (in the store time zone), and lines nobody got', async () => {
    const store = await fresh();
    const a = await product(store, 'A');
    await sold(store, DAY, [{ product: a, name: 'A', quantity: '1', subtotal: 5_000, cost: 1_000 }]);
    await sold(store, DAY, [{ product: a, name: 'A', quantity: '9', subtotal: 45_000, cost: 9_000 }], { status: 'dibatalkan' });
    await sold(store, '2026-11-30T16:00:00Z', [{ product: a, name: 'A', quantity: '4', subtotal: 20_000, cost: 4_000 }]);
    // 17:30 UTC on the 31st is already 1 January in Jakarta.
    await sold(store, '2026-12-31T17:30:00Z', [{ product: a, name: 'A', quantity: '2', subtotal: 10_000, cost: 2_000 }]);
    // A line the buyer did not get: it has no price.
    await sold(store, DAY, [{ product: a, name: 'A', quantity: '1', subtotal: 0, cost: 0 }]);
    expect((await get(store, `?${RANGE}`)).items).toMatchObject([{ quantity: '1', sales: 5_000 }]);
  });

  it('can be narrowed to the Kasir or to online orders', async () => {
    const store = await fresh();
    const a = await product(store, 'A'), b = await product(store, 'B');
    await sold(store, DAY, [{ product: a, name: 'A', quantity: '1', subtotal: 5_000, cost: 1_000 }], { source: 'kasir' });
    await sold(store, DAY, [{ product: b, name: 'B', quantity: '1', subtotal: 7_000, cost: 1_000 }], { source: 'web' });
    expect((await get(store, `?${RANGE}&source=kasir`)).items.map((i) => i.name)).toEqual(['A']);
    const online = await get(store, `?${RANGE}&source=online`);
    expect(online.items.map((i) => i.name)).toEqual(['B']);
    expect(online.totalSales).toBe(7_000);
  });

  it('cuts the list at the limit but still reports the total of all sales for the share', async () => {
    const store = await fresh();
    for (const name of ['P1', 'P2', 'P3']) await sold(store, DAY, [{ product: await product(store, name), name, quantity: '1', subtotal: 1_000, cost: 500 }]);
    const report = await get(store, `?${RANGE}&limit=2`);
    expect(report.items).toHaveLength(2);
    expect(report.totalSales).toBe(3_000);
  });

  it('is open to the same people as the cash reports and to every plan, and rejects a wrong range', async () => {
    const store = await fresh('pemula');
    expect((await h.request('GET', U(store, `?${RANGE}`), store.cookie)).statusCode).toBe(200);
    expect((await h.request('GET', U(store, '?from=2026-12-31&to=2026-12-01'), store.cookie)).statusCode).toBe(400);
    expect((await h.request('GET', U(store, `?${RANGE}&limit=26`), store.cookie)).statusCode).toBe(400);
    expect((await h.request('GET', U(store, `?${RANGE}&sort=name`), store.cookie)).statusCode).toBe(400);
    expect((await h.app.inject({ method: 'GET', url: U(store, `?${RANGE}`) })).statusCode).toBe(401);
  });

  it('never shows another store its figures', async () => {
    const mine = await fresh(), other = await fresh();
    await sold(mine, DAY, [{ product: await product(mine, 'Milik saya'), name: 'Milik saya', quantity: '1', subtotal: 5_000, cost: 1_000 }]);
    expect((await get(other, `?${RANGE}`)).items).toEqual([]);
  });
});

describe('best sellers export', () => {
  const exportUrl = (store: Store, query = '') => `/v1/merchant/stores/${store.storeId}/reports/best-sellers/export${query}`;
  it('gives an Excel file with the period, for Juragan only, to those who may see reports', async () => {
    const store = await fresh('pedagang');
    await db().update(h.s.subscriptions).set({ plan: 'juragan' }).where(eq(h.s.subscriptions.storeId, store.storeId));
    const rice = await product(store, 'Beras', 'kg');
    await sold(store, DAY, [{ product: rice, name: 'Beras', unit: 'kg', quantity: '2.5', subtotal: 30_000, cost: 20_000 }]);
    const res = await h.request('GET', exportUrl(store, `?${RANGE}`), store.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toContain('terlaris-2026-12-01-2026-12-31.xlsx');
    expect(res.rawPayload.subarray(0, 2).toString()).toBe('PK');

    const free = await fresh('pedagang');
    expect((await h.request('GET', exportUrl(free, `?${RANGE}`), free.cookie)).statusCode).toBe(403);
    const helper = await h.member(store.storeId, 'karyawan', {});
    expect((await h.request('GET', exportUrl(store, `?${RANGE}`), helper.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', exportUrl(store, '?from=2026-12-31&to=2026-12-01'), store.cookie)).statusCode).toBe(400);
  });
});

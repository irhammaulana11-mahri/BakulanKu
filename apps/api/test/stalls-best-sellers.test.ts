/** Best sellers of all of one Juragan owner's stalls: merged by name and unit, never mixing in another owner's stall. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: { storeId: string }, query = '') => `/v1/merchant/stores/${store.storeId}/stalls/best-sellers${query}`;
const RANGE = 'from=2026-12-01&to=2026-12-31';
const DAY = '2026-12-10T05:00:00Z';

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); }, 60_000);
afterAll(() => h?.close());

async function group(plan: 'pedagang' | 'juragan' = 'juragan') {
  const main = await h.store(`tl-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, main.storeId));
  const [market] = await db().select().from(h.s.markets);
  const res = await h.request('POST', `/v1/merchant/stores/${main.storeId}/stalls`, main.cookie, { name: `Cabang ${++n}`, marketId: market!.id, goodsCategory: 'sembako' });
  return { main, branch: { storeId: res.json().storeId as string } };
}
async function sold(storeId: string, name: string, unit: string, quantity: string, subtotal: number, cost: number | null) {
  const [product] = await db().insert(h.s.products).values({ storeId, name, kind: 'kemasan', unit, tracksStock: true }).returning();
  const [order] = await db().insert(h.s.orders).values({
    storeId, buyerName: 'Pembeli', buyerPhone: '+6281200000000', source: 'kasir', status: 'selesai', estimatedTotal: subtotal, finalTotal: subtotal,
    completedAt: new Date(DAY), trackingTokenHash: crypto.randomUUID(),
  }).returning();
  const [item] = await db().insert(h.s.orderItems).values({
    orderId: order!.id, storeId, productId: product!.id, productName: name, unit, requestedQuantity: quantity, finalQuantity: quantity,
    unitPrice: subtotal, estimatedSubtotal: subtotal, finalSubtotal: subtotal,
  }).returning();
  if (cost !== null) await db().insert(h.s.orderItemCosts).values({ orderItemId: item!.id, storeId, cost });
}
type Item = { name: string; unit: string; quantity: string; sales: number; cost: number | null; profit: number | null; byStall: { name: string; quantity: string }[] };
const get = async (store: { storeId: string; cookie?: string }, cookie: string, query = '') => {
  const res = await h.request('GET', U(store, query), cookie);
  return { status: res.statusCode, body: res.json() as { items: Item[]; totalSales: number; stallCount: number } };
};

describe('best sellers of all stalls', () => {
  it('adds the same good of every stall (name and unit, any case) and says where it sold', async () => {
    const { main, branch } = await group();
    await sold(main.storeId, 'Beras', 'kg', '5', 70_000, 50_000);
    await sold(branch.storeId, ' beras', 'kg', '3.5', 49_000, 35_000);
    await sold(branch.storeId, 'Teh', 'pcs', '2', 10_000, 6_000);
    const { status, body } = await get(main, main.cookie, `?${RANGE}`);
    expect(status).toBe(200);
    expect(body).toMatchObject({ stallCount: 2, totalSales: 129_000 });
    expect(body.items.map((i) => [i.unit, i.quantity, i.sales, i.profit])).toEqual([['kg', '8.5', 119_000, 34_000], ['pcs', '2', 10_000, 4_000]]);
    expect(body.items[0]!.byStall.map((s) => s.quantity).sort()).toEqual(['3.5', '5']);
    // Asked from the branch, the same answer.
    expect((await get(branch, main.cookie, `?${RANGE}`)).body.totalSales).toBe(129_000);
  });

  it('does not merge different units, and gives no profit when one stall lacks a cost', async () => {
    const { main, branch } = await group();
    await sold(main.storeId, 'Gula', 'kg', '2', 30_000, 20_000);
    await sold(branch.storeId, 'Gula', 'pcs', '1', 5_000, 3_000);
    await sold(main.storeId, 'Kopi', 'pcs', '1', 8_000, 5_000);
    await sold(branch.storeId, 'Kopi', 'pcs', '1', 8_000, null);
    const { body } = await get(main, main.cookie, `?${RANGE}&sort=sales`);
    expect(body.items.map((i) => `${i.name}:${i.unit}`)).toEqual(['Gula:kg', 'Kopi:pcs', 'Gula:pcs']);
    expect(body.items.find((i) => i.name === 'Kopi')).toMatchObject({ sales: 16_000, cost: null, profit: null });
  });

  it('respects the limit and the period, and leaves out another owner\'s stalls', async () => {
    const { main, branch } = await group();
    const other = await group();
    await sold(main.storeId, 'A', 'pcs', '3', 3_000, 1_000);
    await sold(branch.storeId, 'B', 'pcs', '2', 2_000, 1_000);
    await sold(other.main.storeId, 'Asing', 'pcs', '99', 99_000, 1_000);
    const limited = (await get(main, main.cookie, `?${RANGE}&limit=1`)).body;
    expect(limited.items.map((i) => i.name)).toEqual(['A']);
    expect(limited.totalSales).toBe(5_000);
    expect((await get(main, main.cookie, 'from=2025-01-01&to=2025-01-31'.replace(/^/, '?'))).body.items).toEqual([]);
    const bad = await h.request('GET', U(main, '?from=2026-12-31&to=2026-12-01'), main.cookie);
    expect([bad.statusCode, bad.json().error.code]).toEqual([400, 'rentang_tanggal']);
  });

  it('is Juragan only, the owner\'s alone, and closed to outsiders', async () => {
    const { main } = await group();
    const helper = await h.member(main.storeId, 'karyawan', ['kas.lihat_laporan'] as never);
    expect((await get(main, helper.cookie)).status).toBe(403);
    const stranger = await h.store(`tl-luar-${++n}`);
    expect((await get(main, stranger.cookie)).status).toBe(404);
    expect((await h.app.inject({ method: 'GET', url: U(main) })).statusCode).toBe(401);
    await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, main.storeId));
    expect((await get(main, main.cookie)).status).toBe(403);
  });
});

describe('best sellers of all stalls as Excel', () => {
  const X = (store: { storeId: string }, query = '') => `/v1/merchant/stores/${store.storeId}/stalls/best-sellers/export${query}`;
  it('is a file for the owner of a Juragan group, refuses the rest, and rejects a backwards period', async () => {
    const { main, branch } = await group();
    await sold(main.storeId, 'Beras', 'kg', '5', 70_000, 50_000);
    await sold(branch.storeId, 'Beras', 'kg', '3', 42_000, 30_000);
    const res = await h.request('GET', X(main, `?${RANGE}`), main.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toContain(`terlaris-semua-lapak-2026-12-01-2026-12-31.xlsx`);
    expect(res.rawPayload.subarray(0, 2).toString()).toBe('PK');
    expect((await h.request('GET', X(branch, `?${RANGE}`), main.cookie)).statusCode).toBe(200);
    expect((await h.request('GET', X(main, '?from=2026-12-31&to=2026-12-01'), main.cookie)).statusCode).toBe(400);
    const helper = await h.member(main.storeId, 'karyawan', { 'kas.lihat_laporan': true } as never);
    expect((await h.request('GET', X(main, `?${RANGE}`), helper.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', X(main), (await h.store(`tl-x-${++n}`)).cookie)).statusCode).toBe(404);
    await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, main.storeId));
    expect((await h.request('GET', X(main, `?${RANGE}`), main.cookie)).statusCode).toBe(403);
  });
});

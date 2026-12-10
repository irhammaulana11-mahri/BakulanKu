/** Feature 4: profit report. Sales minus the cost taken at handover minus running costs; unknown cost is never guessed. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: Store) => `/v1/merchant/stores/${store.storeId}/profit/report`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
afterAll(() => h?.close());

async function fresh(plan: 'pemula' | 'pedagang' = 'pedagang') {
  const store = await h.store(`unt-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
/** A finished order at `completedAt` with the given lines: [name, subtotal, cost | null | 'none' (no cost row at all)]. */
async function sold(store: Store, completedAt: string, lines: [string, number, number | null | 'none'][], status: 'selesai' | 'dibatalkan' = 'selesai') {
  const total = lines.reduce((sum, [, subtotal]) => sum + subtotal, 0);
  const [order] = await db().insert(h.s.orders).values({
    storeId: store.storeId, buyerName: 'Pembeli', buyerPhone: '+6281200000000', source: 'web', status,
    estimatedTotal: total, finalTotal: total, completedAt: new Date(completedAt), trackingTokenHash: crypto.randomUUID(),
  }).returning();
  for (const [name, subtotal, cost] of lines) {
    const [item] = await db().insert(h.s.orderItems).values({
      orderId: order!.id, storeId: store.storeId, productName: name, unit: 'pcs', requestedQuantity: '1', finalQuantity: '1',
      unitPrice: subtotal, estimatedSubtotal: subtotal, finalSubtotal: subtotal,
    }).returning();
    if (cost !== 'none') await db().insert(h.s.orderItemCosts).values({ orderItemId: item!.id, storeId: store.storeId, cost });
  }
}
async function spend(store: Store, amount: number, date: string, category: 'kulakan' | 'transport' | 'retribusi', voided = false) {
  await db().insert(h.s.expenses).values({
    storeId: store.storeId, category, amount, date, recordedBy: store.owner.id,
    ...(voided ? { voidedAt: new Date(), voidedBy: store.owner.id } : {}),
  });
}
const report = (store: Store, query: string, cookie = store.cookie) => h.request('GET', `${U(store)}${query}`, cookie);
const P = '?from=2026-12-01&to=2026-12-06';

describe('the profit report', () => {
  it('sales minus cost of goods minus running costs; purchases are not a running cost', async () => {
    const A = await fresh();
    await sold(A, '2026-12-02T03:00:00Z', [['Mi', 5_000, 3_000], ['Kopi', 2_000, 1_500]]);
    await sold(A, '2026-12-03T03:00:00Z', [['Mi', 5_000, 3_000]]);
    await spend(A, 1_000, '2026-12-02', 'transport');
    await spend(A, 500, '2026-12-04', 'retribusi');
    await spend(A, 100_000, '2026-12-02', 'kulakan');
    const res = await report(A, P);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      from: '2026-12-01', to: '2026-12-06', sales: 12_000, salesWithCost: 12_000, salesWithoutCost: 0, linesWithoutCost: 0,
      costOfGoods: 7_500, grossProfit: 4_500, operatingExpenses: 1_500, profit: 3_000, complete: true,
    });
    expect(res.json().expensesByCategory.map((e: { category: string; amount: number }) => [e.category, e.amount]).sort()).toEqual([['retribusi', 500], ['transport', 1_000]]);
    expect(res.json().products).toEqual([
      { productName: 'Mi', sales: 10_000, costOfGoods: 6_000, profit: 4_000 },
      { productName: 'Kopi', sales: 2_000, costOfGoods: 1_500, profit: 500 },
    ]);
  });

  it('never guesses an unknown cost: those lines are counted apart and the report says it is not complete', async () => {
    const A = await fresh();
    await sold(A, '2026-12-02T03:00:00Z', [['Mi', 5_000, 3_000], ['Sayur', 4_000, null], ['Ikat', 1_000, 'none']]);
    const body = (await report(A, P)).json();
    expect(body).toMatchObject({ sales: 10_000, salesWithCost: 5_000, salesWithoutCost: 5_000, linesWithoutCost: 2, costOfGoods: 3_000, grossProfit: 2_000, profit: 2_000, complete: false });
    expect(body.products.map((p: { productName: string }) => p.productName)).toEqual(['Mi']);
  });

  it('leaves out cancelled orders, cancelled expenses, and other periods; the day is the store\'s own (WIB)', async () => {
    const A = await fresh();
    await sold(A, '2026-12-02T03:00:00Z', [['Mi', 5_000, 3_000]], 'dibatalkan');
    await spend(A, 700, '2026-12-02', 'transport', true);
    await sold(A, '2026-11-30T03:00:00Z', [['Lama', 9_000, 1_000]]);
    await sold(A, '2026-12-07T03:00:00Z', [['Nanti', 9_000, 1_000]]);
    // 30 Nov 20:00 UTC is 1 Dec 03:00 in WIB: it belongs to 1 December. 6 Dec 20:00 UTC is already 7 December.
    await sold(A, '2026-11-30T20:00:00Z', [['Dini hari', 2_000, 1_000]]);
    await sold(A, '2026-12-06T20:00:00Z', [['Lewat tengah malam', 3_000, 1_000]]);
    const body = (await report(A, P)).json();
    expect(body).toMatchObject({ sales: 2_000, costOfGoods: 1_000, operatingExpenses: 0, profit: 1_000 });
    expect(body.products.map((p: { productName: string }) => p.productName)).toEqual(['Dini hari']);
  });

  it('a loss is a negative profit, and an empty period is zeros', async () => {
    const A = await fresh();
    await sold(A, '2026-12-02T03:00:00Z', [['Mi', 5_000, 3_000]]);
    await spend(A, 9_000, '2026-12-02', 'transport');
    expect((await report(A, P)).json()).toMatchObject({ grossProfit: 2_000, operatingExpenses: 9_000, profit: -7_000 });
    expect((await report(A, '?from=2025-01-01&to=2025-01-31')).json()).toMatchObject({ sales: 0, profit: 0, complete: true, products: [] });
  });

  it('refuses a backwards or too long period', async () => {
    const A = await fresh();
    expect((await report(A, '?from=2026-12-06&to=2026-12-01')).json().error.code).toBe('rentang_tanggal');
    expect((await report(A, '?from=2025-01-01&to=2026-12-31')).json().error.code).toBe('rentang_terlalu_panjang');
  });
});

describe('who sees it', () => {
  it('Pemula gets 403 fitur_paket; an employee gets 403; another store sees nothing of it', async () => {
    const P1 = await fresh('pemula');
    const res = await report(P1, P);
    expect([res.statusCode, res.json().error.code]).toEqual([403, 'fitur_paket']);
    const A = await fresh();
    await sold(A, '2026-12-02T03:00:00Z', [['Mi', 5_000, 3_000]]);
    const staff = await h.member(A.storeId, 'karyawan', { 'produk.ubah': true });
    expect((await report(A, P, staff.cookie)).statusCode).toBe(403);
    const B = await fresh();
    expect((await report(B, P)).json().sales).toBe(0);
    expect((await h.request('GET', U(A) + P, B.cookie)).statusCode).toBe(404);
  });
});

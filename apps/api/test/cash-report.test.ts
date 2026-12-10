/** The cash report for a period: totals, per day, by how it was paid and by kind of expense. Corrections net out; stores never mix. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';
import { unzip } from './unzip';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const U = (store: Store) => `/v1/merchant/stores/${store.storeId}/cash/report`;
const db = () => h.t.owner.db;
let n = 0;

beforeAll(async () => { h = await createHarness(); });
afterAll(() => h?.close());

/** A paid store. Its fixture has one Rp5.000 expense on 7 Dec 2026, so the tests keep their periods away from that day. */
async function fresh(plan: 'pemula' | 'pedagang' = 'pedagang') {
  const store = await h.store(`lap-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const report = (store: Store, query = '', cookie = store.cookie) => h.request('GET', `${U(store)}${query}`, cookie);

async function moneyIn(store: Store, amount: number, date: string, channel: 'tunai' | 'qris_di_lapak' | null = 'tunai') {
  await db().insert(h.s.cashEntries).values({ storeId: store.storeId, direction: 'masuk', amount, source: channel ? 'pesanan' : 'kasir', channel, date, recordedBy: store.owner.id });
}
async function spend(store: Store, amount: number, date: string, category: 'kulakan' | 'transport' = 'kulakan') {
  const [expense] = await db().insert(h.s.expenses).values({ storeId: store.storeId, category, amount, date, recordedBy: store.owner.id }).returning();
  const [entry] = await db().insert(h.s.cashEntries).values({ storeId: store.storeId, direction: 'keluar', amount, source: 'pengeluaran', expenseId: expense!.id, date, recordedBy: store.owner.id }).returning();
  return { expense: expense!, entry: entry! };
}

describe('the report', () => {
  it('adds up the period, per day, by channel and by kind of expense, and leaves out other periods', async () => {
    const A = await fresh();
    await moneyIn(A, 50_000, '2026-11-30'); // before
    await moneyIn(A, 20_000, '2026-12-01'); await moneyIn(A, 30_000, '2026-12-01', 'qris_di_lapak'); await moneyIn(A, 10_000, '2026-12-03', null);
    await spend(A, 8_000, '2026-12-01'); await spend(A, 2_000, '2026-12-03', 'transport');
    await moneyIn(A, 99_000, '2026-12-08'); // after (the fixture's own Rp5.000 expense is on the 7th)
    const res = await report(A, '?from=2026-12-01&to=2026-12-06');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      from: '2026-12-01', to: '2026-12-06', moneyIn: 60_000, moneyOut: 10_000, net: 50_000,
      days: [{ date: '2026-12-01', moneyIn: 50_000, moneyOut: 8_000 }, { date: '2026-12-03', moneyIn: 10_000, moneyOut: 2_000 }],
      inByChannel: expect.arrayContaining([{ channel: 'tunai', amount: 20_000 }, { channel: 'qris_di_lapak', amount: 30_000 }, { channel: null, amount: 10_000 }]),
      outByCategory: expect.arrayContaining([{ category: 'kulakan', amount: 8_000 }, { category: 'transport', amount: 2_000 }]),
    });
    expect(res.json().inByChannel).toHaveLength(3);
    expect(res.json().outByCategory).toHaveLength(2);
  });

  it('counts a voided expense as less money out, on the day it was spent, and a reversed sale as less money in', async () => {
    const A = await fresh();
    const { expense, entry } = await spend(A, 8_000, '2026-12-02');
    await moneyIn(A, 40_000, '2026-12-02');
    await db().insert(h.s.cashEntries).values({
      storeId: A.storeId, direction: 'masuk', amount: 8_000, source: 'koreksi', expenseId: expense.id, reversesId: entry.id, date: '2026-12-02', recordedBy: A.owner.id,
    });
    await db().update(h.s.expenses).set({ voidedAt: new Date() }).where(eq(h.s.expenses.id, expense.id));
    const [sale] = await db().insert(h.s.cashEntries).values({ storeId: A.storeId, direction: 'masuk', amount: 15_000, source: 'kasir', channel: 'tunai', date: '2026-12-02', recordedBy: A.owner.id }).returning();
    await db().insert(h.s.cashEntries).values({ storeId: A.storeId, direction: 'keluar', amount: 15_000, source: 'koreksi', channel: 'tunai', reversesId: sale!.id, date: '2026-12-02', recordedBy: A.owner.id });
    const body = (await report(A, '?from=2026-12-02&to=2026-12-02')).json();
    expect(body).toMatchObject({ moneyIn: 40_000, moneyOut: 0, net: 40_000 });
    expect(body.outByCategory.reduce((sum: number, row: { amount: number }) => sum + row.amount, 0)).toBe(0);
    expect(body.inByChannel).toEqual([{ channel: 'tunai', amount: 40_000 }]);
  });

  it('keeps what is left of a kind after one of two expenses is voided, and drops a day that came to nothing', async () => {
    const A = await fresh();
    await spend(A, 6_000, '2026-12-02');
    const { expense, entry } = await spend(A, 4_000, '2026-12-02');
    await db().insert(h.s.cashEntries).values({ storeId: A.storeId, direction: 'masuk', amount: 4_000, source: 'koreksi', expenseId: expense.id, reversesId: entry.id, date: '2026-12-02', recordedBy: A.owner.id });
    const gone = await spend(A, 3_000, '2026-12-03', 'transport');
    await db().insert(h.s.cashEntries).values({ storeId: A.storeId, direction: 'masuk', amount: 3_000, source: 'koreksi', expenseId: gone.expense.id, reversesId: gone.entry.id, date: '2026-12-03', recordedBy: A.owner.id });
    const body = (await report(A, '?from=2026-12-01&to=2026-12-06')).json();
    expect(body.outByCategory).toEqual([{ category: 'kulakan', amount: 6_000 }]);
    expect(body.days).toEqual([{ date: '2026-12-02', moneyIn: 0, moneyOut: 6_000 }]);
    expect(body.moneyOut).toBe(6_000);
  });

  it('defaults to this month in the store\'s own days, and an empty period is all zeros', async () => {
    const A = await fresh();
    const body = (await report(A)).json();
    expect(body.to).toBe((await h.request('GET', `/v1/merchant/stores/${A.storeId}/cash/summary`, A.cookie)).json().date);
    expect(body.from).toBe(`${body.to.slice(0, 8)}01`);
    const empty = (await report(A, '?from=2020-01-01&to=2020-01-31')).json();
    expect(empty).toEqual({ from: '2020-01-01', to: '2020-01-31', moneyIn: 0, moneyOut: 0, net: 0, days: [], inByChannel: [], outByCategory: [] });
  });

  it('refuses a reversed range and a period longer than 366 days', async () => {
    const A = await fresh();
    expect((await report(A, '?from=2026-12-10&to=2026-12-01')).statusCode).toBe(400);
    const long = await report(A, '?from=2025-01-01&to=2026-12-31');
    expect(long.statusCode).toBe(400);
    expect(long.json().error.code).toBe('rentang_terlalu_panjang');
    expect((await report(A, '?from=2025-12-30&to=2026-12-31')).json().error.code).toBe('rentang_terlalu_panjang'); // 367 days
    expect((await report(A, '?from=2025-12-31&to=2026-12-31')).statusCode).toBe(200); // 366 days
    expect((await report(A, '?from=2026-12-10&to=2026-12-01')).json().error.code).toBe('rentang_tanggal');
  });
});

describe('who sees it', () => {
  it('is on every plan: Pemula reads it too', async () => {
    const P = await fresh('pemula');
    expect((await report(P)).statusCode).toBe(200);
  });

  it('needs kas.lihat_laporan: an employee gets 403, whatever was granted', async () => {
    const A = await fresh();
    const staff = await h.member(A.storeId, 'karyawan', { 'kas.lihat_laporan': true, 'produk.ubah': true });
    expect((await report(A, '', staff.cookie)).statusCode).toBe(403);
  });

  it('never shows another store\'s money, and another owner gets 404', async () => {
    const A = await fresh();
    const B = await fresh();
    await moneyIn(B, 77_000, '2026-12-05');
    const own = (await report(A, '?from=2026-12-05&to=2026-12-05')).json();
    expect(own.moneyIn).toBe(0);
    expect((await h.request('GET', `${U(B)}?from=2026-12-05&to=2026-12-05`, A.cookie)).statusCode).toBe(404);
  });
});

describe('the Excel export', () => {
  const download = (store: Store, query = '', cookie = store.cookie) => h.request('GET', `/v1/merchant/stores/${store.storeId}/cash/export${query}`, cookie);
  const juragan = async () => { const s = await fresh(); await db().update(h.s.subscriptions).set({ plan: 'juragan' }).where(eq(h.s.subscriptions.storeId, s.storeId)); return s; };
  const sheets = (res: { rawPayload: Buffer }) => unzip(res.rawPayload);

  it('is a workbook with the summary, per-day, channel, kind and ledger sheets, and the numbers of the report', async () => {
    const A = await juragan();
    await moneyIn(A, 20_000, '2026-12-01'); await spend(A, 8_000, '2026-12-01');
    const res = await download(A, '?from=2026-12-01&to=2026-12-06');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toBe('attachment; filename="kas-2026-12-01-2026-12-06.xlsx"');
    expect(res.headers['cache-control']).toBe('no-store');
    const files = sheets(res);
    expect(files['xl/workbook.xml']).toMatch(/Ringkasan[\s\S]*Per hari[\s\S]*Cara bayar[\s\S]*Jenis pengeluaran[\s\S]*Buku kas[\s\S]*Untung rugi/);
    expect(files['xl/worksheets/sheet1.xml']).toContain('<v>20000</v>');
    expect(files['xl/worksheets/sheet1.xml']).toContain('<v>12000</v>');
    expect(files['xl/worksheets/sheet5.xml']).toContain('Pengeluaran');
    expect(files['xl/worksheets/sheet6.xml']).toContain('Biaya selain kulakan');
  });

  it('holds nothing about buyers: no names, phone numbers, order ids or notes', async () => {
    const A = await juragan();
    const [order] = await db().insert(h.s.orders).values({ storeId: A.storeId, buyerName: 'Bu Rahasia', buyerPhone: '+6281299998888', source: 'web', status: 'selesai', estimatedTotal: 9_000, finalTotal: 9_000, trackingTokenHash: crypto.randomUUID() }).returning();
    await db().insert(h.s.cashEntries).values({ storeId: A.storeId, direction: 'masuk', amount: 9_000, source: 'pesanan', channel: 'tunai', orderId: order!.id, description: 'Catatan Bu Rahasia 0812', date: '2026-12-02', recordedBy: A.owner.id });
    const all = Object.values(sheets(await download(A, '?from=2026-12-01&to=2026-12-06'))).join('\n');
    for (const secret of ['Rahasia', '99998888', order!.id, 'Catatan']) expect(all).not.toContain(secret);
  });

  it('is Juragan only: Pedagang and Pemula get 403 fitur_paket', async () => {
    for (const plan of ['pedagang', 'pemula'] as const) {
      const res = await download(await fresh(plan));
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('fitur_paket');
    }
  });

  it('needs kas.lihat_laporan, keeps stores apart, and takes the same period rules', async () => {
    const A = await juragan();
    const B = await juragan();
    await moneyIn(B, 77_000, '2026-12-05');
    const staff = await h.member(A.storeId, 'karyawan', { 'kas.lihat_laporan': true });
    expect((await download(A, '', staff.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', `/v1/merchant/stores/${B.storeId}/cash/export`, A.cookie)).statusCode).toBe(404);
    expect(sheets(await download(A, '?from=2026-12-05&to=2026-12-05'))['xl/worksheets/sheet1.xml']).not.toContain('77000');
    expect((await download(A, '?from=2026-12-10&to=2026-12-01')).statusCode).toBe(400);
    expect((await download(A, '?from=2025-01-01&to=2026-12-31')).json().error.code).toBe('rentang_terlalu_panjang');
  });
});

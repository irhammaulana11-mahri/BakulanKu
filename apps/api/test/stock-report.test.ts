/** The stock in and out report: per product, what the shelf held, what moved, and what it holds now. Pedagang and Juragan only. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';
import { unzip } from './unzip';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
let P: typeof A;
let J: typeof A;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
const report = (store = A, query = '', cookie = store.cookie) => h.request('GET', `${M(store.storeId)}/stock/report${query}`, cookie);
const dayAfter = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
type Row = { productId: string; name: string; unit: string; opening: string; received: string; sold: string; damaged: string; adjustment: string; closing: string };
const rowOf = (body: { items: Row[] }, name: string) => body.items.find((i) => i.name === name);

beforeAll(async () => {
  h = await createHarness();
  // Movements are stamped by the database clock; "today" must be the same day.
  h.clock.now = new Date();
  A = await h.store('lap-stok-a');
  B = await h.store('lap-stok-b');
  P = await h.store('lap-stok-pemula');
  // A paid plan for the two stores that read the report; the third stays on the free one.
  for (const store of [A, B]) await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, store.storeId));
  await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, P.storeId));
  J = await h.store('lap-stok-juragan');
  await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'juragan' }).where(eq(h.s.subscriptions.storeId, J.storeId));
});
afterAll(() => h?.close());

const product = async (store: typeof A, body: object) => {
  const response = await h.request('POST', `${M(store.storeId)}/products`, store.cookie, body);
  expect(response.statusCode, response.body).toBe(201);
  return response.json() as { id: string; units: { id: string }[] };
};
const key = () => ({ 'idempotency-key': crypto.randomUUID() });

describe('the stock report', () => {
  it('adds up what came in, what was sold, what broke and what a recount moved, and ends where the shelf stands', async () => {
    const p = await product(A, { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '20' });
    const sold = await h.request('POST', `${M(A.storeId)}/pos-sales`, A.cookie, { items: [{ productId: p.id, unitId: p.units[0]!.id, quantity: '4' }], paymentChannel: 'tunai' }, key());
    expect(sold.statusCode, sold.body).toBe(201);
    expect((await h.request('POST', `${M(A.storeId)}/stock-adjustments`, A.cookie, { productId: p.id, kind: 'rusak', quantity: '2', reason: 'Kemasan sobek' }, key())).statusCode).toBe(201);
    expect((await h.request('POST', `${M(A.storeId)}/stock-adjustments`, A.cookie, { productId: p.id, kind: 'penyesuaian', countedQuantity: '12', reason: 'Hitung ulang' }, key())).statusCode).toBe(201);

    const res = await report();
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    const row = rowOf(body, 'Mi goreng')!;
    expect(row).toMatchObject({ unit: 'pcs', sold: '4', damaged: '2', closing: '12' });
    // Whatever the opening stock was recorded as, the lines add up to what the shelf holds.
    expect(Number(row.opening) + Number(row.received) - Number(row.sold) - Number(row.damaged) + Number(row.adjustment)).toBe(12);
    const onShelf = (await h.t.owner.db.select().from(h.s.productStock).where(eq(h.s.productStock.productId, p.id)))[0]!;
    expect(Number(onShelf.onHand)).toBe(12);
  });

  it('shows the goods that moved before the period as its opening stock, and nothing moved in it', async () => {
    const p = await product(A, { name: 'Gula pasir', kind: 'timbang', unit: 'kg', price: 15000, tracksStock: true, initialStock: '8.5' });
    const today = (await report()).json().to as string;
    const later = await report(A, `?from=${dayAfter(today, 2)}&to=${dayAfter(today, 3)}`);
    expect(later.statusCode, later.body).toBe(200);
    expect(rowOf(later.json(), 'Gula pasir')).toEqual({
      productId: p.id, name: 'Gula pasir', unit: 'kg', opening: '8.5', received: '0', sold: '0', damaged: '0', adjustment: '0', closing: '8.5',
    });
    // Before anything moved, the product is not in the report.
    const before = await report(A, `?from=${dayAfter(today, -30)}&to=${dayAfter(today, -29)}`);
    expect(rowOf(before.json(), 'Gula pasir')).toBeUndefined();
  });

  it('refuses a backwards period and one longer than 366 days', async () => {
    const today = (await report()).json().to as string;
    expect((await report(A, `?from=${today}&to=${dayAfter(today, -1)}`)).json().error.code).toBe('rentang_tanggal');
    const long = await report(A, `?from=${dayAfter(today, -400)}&to=${today}`);
    expect([long.statusCode, long.json().error.code]).toEqual([400, 'rentang_terlalu_panjang']);
  });

  it('shows only the store’s own products', async () => {
    await product(B, { name: 'Barang toko lain', kind: 'kemasan', unit: 'pcs', price: 1000, initialStock: '5' });
    expect(rowOf((await report()).json(), 'Barang toko lain')).toBeUndefined();
    expect(rowOf((await report(B)).json(), 'Barang toko lain')).toMatchObject({ closing: '5' });
  });

  it('carries quantities only: no cost of goods', async () => {
    const res = await report();
    expect(res.body).not.toMatch(/value|nilai|cost|modal|hpp/i);
  });

  it('is for Pedagang and Juragan, not for Pemula, and is refused without being signed in', async () => {
    const refused = await report(P);
    expect([refused.statusCode, refused.json().error.code]).toEqual([403, 'fitur_paket']);
    expect((await h.app.inject({ method: 'GET', url: `${M(A.storeId)}/stock/report` })).statusCode).toBe(401);
  });

  it('needs the permission to see stock', async () => {
    const plain = await h.member(A.storeId, 'pembeli');
    expect((await report(A, '', plain.cookie)).statusCode).toBeGreaterThanOrEqual(403);
  });
});

describe('the Excel export of the stock report', () => {
  const download = (store: typeof A, query = '', cookie = store.cookie) => h.request('GET', `${M(store.storeId)}/stock/export${query}`, cookie);

  it('is a workbook with the summary and one row per product, quantities as numbers', async () => {
    await product(J, { name: 'Gula pasir', kind: 'timbang', unit: 'kg', price: 15000, tracksStock: true, initialStock: '8.5' });
    const res = await download(J);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="stok-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}\.xlsx"$/);
    expect(res.headers['cache-control']).toBe('no-store');
    const files = unzip(res.rawPayload);
    expect(files['xl/workbook.xml']).toMatch(/Ringkasan[\s\S]*Stok per barang/);
    expect(files['xl/worksheets/sheet2.xml']).toContain('Gula pasir');
    expect(files['xl/worksheets/sheet2.xml']).toContain('<v>8.5</v>');
    expect(files['xl/worksheets/sheet1.xml']).toContain('Laporan keluar masuk barang');
  });

  it('is Juragan only: Pedagang and Pemula get 403 fitur_paket, and another store’s goods never show', async () => {
    for (const store of [A, P]) {
      const res = await download(store);
      expect([res.statusCode, res.json().error.code]).toEqual([403, 'fitur_paket']);
    }
    expect(Object.values(unzip((await download(J)).rawPayload)).join('\n')).not.toContain('Barang toko lain');
    expect((await download(J, '?from=2026-12-10&to=2026-12-01')).statusCode).toBe(400);
  });
});

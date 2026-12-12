/** Stock count: owner only; start, count (saved in batches), finish with a confirmation, then the result. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, id, me, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath, type Routes } from './support/merchant';

const line = (n: number, name: string, unit: string, recorded: string, counted: string | null = null, difference: string | null = null, adjustment: string | null = null) =>
  ({ productId: id(n), productName: name, unit, recorded, counted, difference, adjustment });
const take = (fields: object = {}) => apiSchema.stockTake.parse({
  id: id(700), date: '2026-12-10', status: 'berjalan', note: null, recordedByName: 'Bu Sri', lineCount: 2, countedCount: 0, finishedAt: null,
  lines: [line(103, 'Sabun Lifebuoy', 'pcs', '3'), line(104, 'Kopi sachet', 'sachet', '40')], ...fields,
});
const summary = (status: 'berjalan' | 'selesai', countedCount = 0) => ({ id: id(700), date: '2026-12-10', status, note: null, recordedByName: 'Bu Sri', lineCount: 2, countedCount, finishedAt: status === 'selesai' ? '2026-12-10T08:00:00.000Z' : null });
const routes = (overrides: Routes = {}) => merchantRoutes(overrides);

test('with nothing running, the owner starts a count and sees the lines to fill in', async ({ page }) => {
  let started = false;
  await mockApi(page, routes({
    [`GET ${storePath('/stock-takes')}`]: () => ({ items: started ? [summary('berjalan')] : [], nextCursor: null }),
    [`POST ${storePath('/stock-takes')}`]: () => { started = true; return { status: 201, body: take() }; },
    [`GET ${storePath(`/stock-takes/${id(700)}`)}`]: () => ({ body: take() }),
  }));
  await page.goto('/pedagang/opname');
  await expect(page.getByText('Belum ada stok opname')).toBeVisible();
  await page.getByRole('button', { name: 'Mulai stok opname' }).click();
  await expect(page.getByText('Sabun Lifebuoy', { exact: true })).toBeVisible();
  await expect(page.getByText('Di catatan: 40 sachet')).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}/opname.png` });
});

test('counting saves only what was typed, and finishing asks first and then shows the result', async ({ page }) => {
  let counts: unknown;
  let finished = false;
  await mockApi(page, routes({
    [`GET ${storePath('/stock-takes')}`]: () => ({ items: [summary(finished ? 'selesai' : 'berjalan', finished ? 1 : 0)], nextCursor: null }),
    [`GET ${storePath(`/stock-takes/${id(700)}`)}`]: () => ({ body: take(finished ? { status: 'selesai', finishedAt: '2026-12-10T08:00:00.000Z', countedCount: 1, lines: [line(103, 'Sabun Lifebuoy', 'pcs', '3', '2', '-1', '-1'), line(104, 'Kopi sachet', 'sachet', '40')] } : {}) }),
    [`PATCH ${storePath(`/stock-takes/${id(700)}/counts`)}`]: (request) => {
      counts = request.postDataJSON();
      return { body: take({ countedCount: 1, lines: [line(103, 'Sabun Lifebuoy', 'pcs', '3', '2', '-1'), line(104, 'Kopi sachet', 'sachet', '40')] }) };
    },
    [`POST ${storePath(`/stock-takes/${id(700)}/finish`)}`]: () => { finished = true; return { body: take({ status: 'selesai', finishedAt: '2026-12-10T08:00:00.000Z', countedCount: 1, lines: [line(103, 'Sabun Lifebuoy', 'pcs', '3', '2', '-1', '-1'), line(104, 'Kopi sachet', 'sachet', '40')] }) }; },
  }));
  await page.goto('/pedagang/opname');
  await page.getByRole('listitem').filter({ hasText: 'Sabun Lifebuoy' }).getByLabel('Hasil hitung (pcs)').fill('2');
  await page.getByRole('button', { name: 'Selesaikan opname' }).first().click();
  await expect(page.getByText('Selesaikan stok opname?')).toBeVisible();
  expect(counts).toEqual({ counts: [{ productId: id(103), counted: '2' }] });
  await page.getByRole('button', { name: 'Ya, selesaikan' }).click();
  await expect(page.getByText('Stok opname selesai dan stok telah disesuaikan.')).toBeVisible();
  await expect(page.getByText('Catatan 3 → Hitung 2 pcs')).toBeVisible();
  await expect(page.getByText('-1', { exact: true })).toBeVisible();
});

test('a fraction of a pack is refused on the screen before anything is sent', async ({ page }) => {
  const calls = await mockApi(page, routes({
    [`GET ${storePath('/stock-takes')}`]: () => ({ items: [summary('berjalan')], nextCursor: null }),
    [`GET ${storePath(`/stock-takes/${id(700)}`)}`]: () => ({ body: take() }),
  }));
  await page.goto('/pedagang/opname');
  await page.getByRole('listitem').filter({ hasText: 'Sabun Lifebuoy' }).getByLabel('Hasil hitung (pcs)').fill('1,5');
  await page.getByRole('button', { name: 'Simpan hitungan' }).first().click();
  await expect(page.getByText(/bulat|tidak boleh/i).first()).toBeVisible();
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
});

test('an employee sees it is for the owner; Pemula has the screen too', async ({ page }) => {
  await mockApi(page, routes({ 'GET /v1/me': () => staff(['pesanan.lihat']) }));
  await page.goto('/pedagang/opname');
  await expect(page.getByText('Hanya untuk pemilik')).toBeVisible();
  const free = await page.context().newPage();
  const calls = await mockApi(free, routes({ 'GET /v1/me': () => me({ plan: 'pemula' }) }));
  await free.goto('/pedagang/opname');
  await expect.poll(() => calls.filter((c) => c.path.includes('/stock-takes')).length).toBeGreaterThan(0);
  await expect(free.getByText('Fitur ini ada di paket Pedagang')).toHaveCount(0);
});

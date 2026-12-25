/** Best sellers: ranked per period, honest about a cost that is not known, on the page and on the dashboard. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, me, merchantRoutes, mockApi, scrollWidth, smallTargets, staff, storePath } from './support/merchant';

const REPORT = apiSchema.bestSellers.parse({
  from: '2026-12-01', to: '2026-12-10', source: 'all', sort: 'quantity', totalSales: 200_000,
  items: [
    { productId: null, name: 'Teh botol', unit: 'pcs', quantity: '14', sales: 50_000, cost: 30_000, profit: 20_000 },
    { productId: null, name: 'Beras curah', unit: 'kg', quantity: '2.5', sales: 120_000, cost: null, profit: null },
    { productId: null, name: 'Permen', unit: 'pcs', quantity: '3', sales: 300, cost: 400, profit: -100 },
  ],
});
const URL = storePath('/reports/best-sellers');

test('ranks the products with quantity, sales, share and profit, and does not claim a profit it cannot know', async ({ page }) => {
  await mockApi(page, merchantRoutes({ [`GET ${URL}`]: () => REPORT }));
  await page.goto('/pedagang/kas/terlaris');
  await expect(page.getByRole('heading', { level: 1, name: 'Barang terlaris' })).toBeVisible();
  const list = page.getByRole('region', { name: /barang teratas/ });
  await expect(list.getByText('Teh botol')).toBeVisible();
  await expect(list).toContainText('14 pcs terjual · Rp50.000 · 25% dari penjualan');
  await expect(list).toContainText('2,5 kg terjual');
  await expect(list).toContainText('Untung Rp20.000');
  await expect(list).toContainText('Untung belum lengkap');
  await expect(list).toContainText('Rugi Rp100');
  await expect(list).toContainText('kurang dari 1% dari penjualan');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
});

test('sorting and the source go to the server, and an empty period says so', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ [`GET ${URL}`]: () => ({ ...REPORT, items: [], totalSales: 0 }) }));
  await page.goto('/pedagang/kas/terlaris');
  await expect(page.getByText('Belum ada penjualan selesai pada periode ini.')).toBeVisible();
  await page.getByLabel('Urutkan menurut').selectOption('profit');
  const request = page.waitForRequest((r) => r.url().includes('/reports/best-sellers') && r.url().includes('sort=profit') && r.url().includes('source=kasir'));
  await page.getByLabel('Asal penjualan').selectOption('kasir');
  await request;
  expect(calls.some((c) => c.path.endsWith('/reports/best-sellers'))).toBe(true);
});

test('an employee without the report permission sees no access, and the dashboard card needs the permission too', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat']) }));
  await page.goto('/pedagang/kas/terlaris');
  await expect(page.getByText('Akses laporan dibatasi')).toBeVisible();
  await page.goto('/pedagang/dashboard');
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard Lapak' })).toBeVisible();
  expect(calls.some((c) => c.path.endsWith('/reports/best-sellers'))).toBe(false);
});

test('the dashboard shows the five best sellers of the month with a link to all', async ({ page }) => {
  await mockApi(page, merchantRoutes({
    'GET /v1/me': () => me(),
    [`GET ${URL}`]: () => REPORT,
    [`GET ${storePath('/orders')}`]: () => ({ items: [], nextCursor: null }),
    [`GET ${storePath('/cash/summary')}`]: () => ({ date: '2026-12-10', moneyIn: 0, moneyOut: 0, net: 0, unpaidOrders: 0 }),
  }));
  await page.goto('/pedagang/dashboard');
  const card = page.getByRole('region', { name: '5 barang terlaris bulan ini' });
  await expect(card.getByText('Teh botol')).toBeVisible();
  await expect(card.getByRole('link', { name: /Lihat semua/ })).toHaveAttribute('href', '/pedagang/kas/terlaris');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
});

test('a Juragan owner can switch to all stalls and sees where each good sold; others never get the switch', async ({ page }) => {
  const MAIN = '00000000-0000-4000-8000-0000000000a1';
  const BRANCH = '00000000-0000-4000-8000-0000000000a2';
  const combined = apiSchema.stallsBestSellers.parse({
    from: '2026-12-01', to: '2026-12-10', source: 'all', sort: 'quantity', totalSales: 100_000, stallCount: 2,
    items: [{
      name: 'Beras', unit: 'kg', quantity: '8.5', sales: 100_000, cost: null, profit: null,
      byStall: [{ storeId: MAIN, name: 'Warung Utama', quantity: '5' }, { storeId: BRANCH, name: 'Warung Cabang', quantity: '3.5' }],
    }],
  });
  const owner = me({ plan: 'juragan', permissions: [...me().stores[0]!.permissions, 'lapak.kelola'] });
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => owner, [`GET ${URL}`]: () => REPORT, [`GET ${storePath('/stalls/best-sellers')}`]: () => combined }));
  await page.goto('/pedagang/kas/terlaris');
  await page.getByLabel('Lapak', { exact: true }).selectOption('semua');
  const list = page.getByRole('region', { name: /dari 2 lapak/ });
  await expect(list).toContainText('8,5 kg terjual');
  await expect(list).toContainText('Warung Utama: 5 kg · Warung Cabang: 3,5 kg');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);

  await mockApi(page, merchantRoutes({ [`GET ${URL}`]: () => REPORT }));
  await page.goto('/pedagang/kas/terlaris');
  await expect(page.getByLabel('Urutkan menurut')).toBeVisible();
  await expect(page.getByLabel('Lapak', { exact: true })).toHaveCount(0);
});

test('a period of the owner\'s own dates goes to the server, a backwards one is refused on the spot, and Juragan can download Excel', async ({ page }) => {
  const owner = me({ plan: 'juragan' });
  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => owner, [`GET ${URL}`]: () => REPORT, [`GET ${URL}/export`]: () => ({ ok: true }) }));
  await page.goto('/pedagang/kas/terlaris');
  await page.getByRole('tab', { name: 'Pilih tanggal' }).click();
  await page.getByLabel('Dari tanggal').fill('2026-11-05');
  const ranged = page.waitForRequest((r) => r.url().includes('/reports/best-sellers') && r.url().includes('from=2026-11-05') && r.url().includes('to=2026-11-20'));
  await page.getByLabel('Sampai tanggal').fill('2026-11-20');
  await ranged;
  await page.getByLabel('Sampai tanggal').fill('2026-11-01');
  await expect(page.getByText('Tanggal awal tidak boleh sesudah tanggal akhir.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unduh Excel' })).toBeDisabled();
  await page.getByLabel('Sampai tanggal').fill('2026-11-20');
  const download = page.waitForRequest((r) => r.url().includes('/reports/best-sellers/export') && r.url().includes('from=2026-11-05') && r.url().includes('sort=quantity'));
  await page.getByRole('button', { name: 'Unduh Excel' }).click();
  await download;
  expect(calls.some((c) => c.path.endsWith('/best-sellers/export'))).toBe(true);
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
});

test('Pedagang has no Excel button here', async ({ page }) => {
  await mockApi(page, merchantRoutes({ [`GET ${URL}`]: () => REPORT }));
  await page.goto('/pedagang/kas/terlaris');
  await expect(page.getByRole('button', { name: 'Unduh Excel' })).toHaveCount(0);
});

test('in the all-stalls view the Excel button downloads the combined file', async ({ page }) => {
  const owner = me({ plan: 'juragan', permissions: [...me().stores[0]!.permissions, 'lapak.kelola'] });
  const combined = apiSchema.stallsBestSellers.parse({ from: '2026-12-01', to: '2026-12-10', source: 'all', sort: 'quantity', totalSales: 0, stallCount: 2, items: [] });
  await mockApi(page, merchantRoutes({
    'GET /v1/me': () => owner, [`GET ${URL}`]: () => REPORT, [`GET ${storePath('/stalls/best-sellers')}`]: () => combined,
    [`GET ${storePath('/stalls/best-sellers/export')}`]: () => ({ ok: true }),
  }));
  await page.goto('/pedagang/kas/terlaris');
  await page.getByLabel('Lapak', { exact: true }).selectOption('semua');
  const download = page.waitForRequest((r) => r.url().includes('/stalls/best-sellers/export') && r.url().includes('sort=quantity'));
  await page.getByRole('button', { name: 'Unduh Excel semua lapak' }).click();
  await download;
});

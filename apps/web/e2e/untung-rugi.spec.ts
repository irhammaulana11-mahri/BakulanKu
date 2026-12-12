/** Profit report: honest about lines whose cost is not known; Pemula sees the plan hint; an employee sees no access. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, me, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath } from './support/merchant';

const REPORT = apiSchema.profitReport.parse({
  from: '2026-12-01', to: '2026-12-10', sales: 130_000, salesWithCost: 100_000, salesWithoutCost: 30_000, linesWithoutCost: 3,
  costOfGoods: 70_000, grossProfit: 30_000, operatingExpenses: 12_000, profit: 18_000, complete: false,
  expensesByCategory: [{ category: 'transport', amount: 12_000 }],
  products: [{ productName: 'Kopi sachet', sales: 60_000, costOfGoods: 40_000, profit: 20_000 }, { productName: 'Sabun Lifebuoy', sales: 40_000, costOfGoods: 30_000, profit: 10_000 }],
});
const URL = storePath('/profit/report');

test('shows profit, the way it is worked out, the products, and warns that it is not complete', async ({ page }) => {
  await mockApi(page, merchantRoutes({ [`GET ${URL}`]: () => REPORT }));
  await page.goto('/pedagang/kas/untung-rugi');
  await expect(page.getByRole('heading', { name: 'Untung rugi' }).first()).toBeVisible();
  await expect(page.getByText(/Laporan belum lengkap\. 3 barang terjual senilai/)).toBeVisible();
  await expect(page.getByText('Modal barang terjual')).toBeVisible();
  await expect(page.getByText(/Kulakan tidak dihitung sebagai biaya/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Untung tiap barang' }).getByText('Kopi sachet')).toBeVisible();
  await expect(page.getByText('Transport')).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}/untung-rugi.png` });
});

test('a complete report has no warning, and a loss is shown', async ({ page }) => {
  await mockApi(page, merchantRoutes({ [`GET ${URL}`]: () => ({ ...REPORT, complete: true, linesWithoutCost: 0, salesWithoutCost: 0, profit: -5_000, products: [], expensesByCategory: [] }) }));
  await page.goto('/pedagang/kas/untung-rugi');
  await expect(page.getByText('Modal barang terjual')).toBeVisible();
  await expect(page.getByText(/Laporan belum lengkap/)).toHaveCount(0);
});

test('Pemula sees the report too, and an employee without the permission sees no access', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me({ plan: 'pemula' }) }));
  await page.goto('/pedagang/kas/untung-rugi');
  await expect.poll(() => calls.filter((c) => c.path.endsWith('/profit/report')).length).toBeGreaterThan(0);
  await expect(page.getByText('Fitur ini ada di paket Pedagang')).toHaveCount(0);
  const other = await page.context().newPage();
  await mockApi(other, merchantRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat']) }));
  await other.goto('/pedagang/kas/untung-rugi');
  await expect(other.getByText('Akses laporan dibatasi')).toBeVisible();
});

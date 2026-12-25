/** Low stock on the dashboard: shown only when something needs filling, only to who may see stock, and it opens the product list on that filter. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { me, merchantRoutes, mockApi, scrollWidth, smallTargets, staff, storePath } from './support/merchant';

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const LOW = apiSchema.lowStock.parse({
  emptyCount: 2, lowCount: 3,
  items: [
    { productId: ID(1), name: 'Gula pasir', unit: 'kg', onHand: '0', minimum: '5', level: 'habis' },
    { productId: ID(2), name: 'Teh celup', unit: 'pcs', onHand: '-1', minimum: null, level: 'habis' },
    { productId: ID(3), name: 'Tepung terigu', unit: 'kg', onHand: '1.5', minimum: '5', level: 'menipis' },
  ],
});
const URL = storePath('/stock/low');
const dashboard = {
  [`GET ${storePath('/orders')}`]: () => ({ items: [], nextCursor: null }),
  [`GET ${storePath('/cash/summary')}`]: () => ({ date: '2026-12-10', moneyIn: 0, moneyOut: 0, net: 0, unpaidOrders: 0 }),
};

test('the dashboard names how many goods are empty or low, lists a few, and links to the filtered list', async ({ page }) => {
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me(), [`GET ${URL}`]: () => LOW, ...dashboard }));
  await page.goto('/pedagang/dashboard');
  const card = page.getByRole('region', { name: '2 barang habis, 3 barang hampir habis' });
  await expect(card).toContainText('Gula pasir');
  await expect(card).toContainText('Sisa 1,5 kg (batas 5 kg)');
  await expect(card.getByRole('link', { name: /Lihat semua/ })).toHaveAttribute('href', '/pedagang/produk?stok=perhatian');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  // Only this card: other links on the dashboard ("Kelola pesanan →", "Laporan lengkap →") are older and small.
  expect((await smallTargets(page)).filter((target) => target.name === 'a "Lihat semua →"')).toEqual([]);
});

test('nothing is shown when no goods run low, and an employee who may not see stock never asks', async ({ page }) => {
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me(), [`GET ${URL}`]: () => ({ emptyCount: 0, lowCount: 0, items: [] }), ...dashboard }));
  await page.goto('/pedagang/dashboard');
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard Lapak' })).toBeVisible();
  await expect(page.getByText(/barang habis|hampir habis/)).toHaveCount(0);
  // The first dashboard may still have a request in flight; it must not be counted as the employee's.
  await page.waitForLoadState('networkidle');
  // Let every handler of the first page finish, so none of its late requests lands in the second page's record.
  await page.unrouteAll({ behavior: 'wait' });

  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat']), [`GET ${URL}`]: () => LOW, ...dashboard }));
  await page.goto('/pedagang/dashboard');
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard Lapak' })).toBeVisible();
  expect(calls.some((c) => c.path.endsWith('/stock/low'))).toBe(false);
});

test('the product list opens on the stock attention filter when asked to', async ({ page }) => {
  await mockApi(page, merchantRoutes());
  await page.goto('/pedagang/produk?stok=perhatian');
  await expect(page.getByRole('button', { name: /Perlu perhatian stok/ })).toHaveAttribute('aria-pressed', 'true');
});

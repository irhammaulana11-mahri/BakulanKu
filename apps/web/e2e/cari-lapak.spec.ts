/** Cari lapak: the box on the landing page leads to the search, which finds stalls by words and shows what a buyer needs. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkScreen } from './checks';
import { mockApi, ok } from './mock-api';

const item = {
  slug: 'sayur-bu-siti', name: 'Sayur Segar Bu Siti', stall: 'B-12', marketName: 'Pasar Baru', city: 'Bandung',
  latitude: null, longitude: null, isOpen: true,
  isAcceptingOrders: true, categories: ['Sayur & buah', 'Sembako & curah'],
};

test('the landing page box opens the search with the words typed, and a result opens the store', async ({ page }) => {
  const calls = await mockApi(page, {
    'GET /v1/markets': () => ok(apiSchema.marketList, { items: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Pasar Baru', city: 'Bandung' }] }),
    'GET /v1/search/stores': () => ok(apiSchema.storeSearchResult, { items: [item], nextCursor: null }),
  });
  await page.goto('/');
  await page.getByRole('searchbox', { name: /Cari lapak langganan/ }).fill('bu siti');
  await page.getByRole('button', { name: 'Cari lapak' }).first().click();
  await expect(page).toHaveURL(/\/cari\?q=bu\+siti|\/cari\?q=bu%20siti/);
  await page.getByRole('button', { name: 'Mode Daftar' }).click();
  const results = page.getByRole('list', { name: 'Hasil pencarian lapak' });
  await expect(results).toContainText('Sayur Segar Bu Siti');
  await expect(results).toContainText('Menerima pesanan online');
  await expect(results).toContainText('Los B-12');
  await checkScreen(page);
  expect(calls.some((c) => c.key === 'GET /v1/search/stores' && c.url.search.includes('bu'))).toBe(true);
  await results.getByRole('link', { name: /Sayur Segar Bu Siti/ }).click();
  await expect(page).toHaveURL(/\/sayur-bu-siti$/);
});

test('says plainly when nothing is found', async ({ page }) => {
  await mockApi(page, {
    'GET /v1/markets': () => ok(apiSchema.marketList, { items: [] }),
    'GET /v1/search/stores': () => ok(apiSchema.storeSearchResult, { items: [], nextCursor: null }),
  });
  await page.goto('/cari?q=tidak-ada');
  await expect(page.getByText('Lapak tidak ditemukan')).toBeVisible();
});

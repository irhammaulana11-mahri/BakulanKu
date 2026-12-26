/** A laundry sells services: its screens and its public page say "layanan" where the other stalls say "barang". */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { me, merchantRoutes, mockApi } from './support/merchant';
import { ok, uuid } from './mock-api';

test.use({ serviceWorkers: 'block' });

test.describe('merchant screens', () => {
  test('a laundry sees "Layanan" in the menu, the page title and the buttons', async ({ page }) => {
    await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me({ goodsCategory: 'jasa_laundry' }) }));
    await page.goto('/pedagang/produk');
    await expect(page.getByRole('heading', { level: 1, name: 'Layanan' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Layanan' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tambah layanan' }).first()).toBeVisible();
    await expect(page.getByText('Tambah barang')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Produk', exact: true })).toHaveCount(0);
  });

  test('another kind of stall keeps "Produk" and "barang"', async ({ page }) => {
    await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me({ goodsCategory: 'sembako' }) }));
    await page.goto('/pedagang/produk');
    await expect(page.getByRole('heading', { level: 1, name: 'Produk' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tambah barang' }).first()).toBeVisible();
    await expect(page.getByText('layanan', { exact: false })).toHaveCount(0);
  });
});

test.describe('public store page', () => {
  const SLUG = 'laundry-bu-rina';
  const store = (goodsCategory?: 'jasa_laundry' | 'sembako') => ({
    id: uuid(1), slug: SLUG, name: 'Laundry Bu Rina', stall: null, marketName: 'Pasar Baru', phone: '+6281234567890',
    openingHours: null, isAcceptingOrders: true, acceptsPrepay: false, rating: { average: null, count: 0 },
    latitude: null, longitude: null, delivery: { enabled: false, radiusKm: null, fee: 0 }, ...(goodsCategory ? { goodsCategory } : {}),
  });
  const routes = (goodsCategory?: 'jasa_laundry' | 'sembako') => ({
    [`GET /v1/stores/${SLUG}`]: () => ok(apiSchema.publicStore, store(goodsCategory)),
    [`GET /v1/stores/${SLUG}/products`]: () => ok(apiSchema.publicProductList, { categories: [], items: [], nextCursor: null }),
  });

  test('says "layanan" for a laundry, and "barang" for the others and for an answer without the kind', async ({ page }) => {
    await mockApi(page, routes('jasa_laundry'));
    await page.goto(`/${SLUG}`);
    await expect(page.getByText('Belum ada layanan yang dijual')).toBeVisible();
    await expect(page.getByText('Belum ada barang yang dijual')).toHaveCount(0);

    for (const kind of ['sembako', undefined] as const) {
      await mockApi(page, routes(kind));
      await page.goto(`/${SLUG}`);
      await expect(page.getByText('Belum ada barang yang dijual')).toBeVisible();
    }
  });
});

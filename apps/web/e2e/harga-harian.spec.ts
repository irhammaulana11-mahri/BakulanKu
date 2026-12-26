import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import {
  SCREENSHOTS, checkA11y, dailyPrices, id, merchantRoutes, mockApi, scrollWidth, smallTargets, staff, storePath,
} from './support/merchant';

/** The API answers a save with the list for today, with the sent prices checked. */
function saved(body: unknown) {
  const { items } = apiSchema.dailyPriceBody.parse(body);
  return apiSchema.dailyPriceList.parse({
    ...dailyPrices,
    items: dailyPrices.items.map((item) => {
      const sent = items.find((i) => i.productId === item.productId);
      return sent ? { ...item, price: sent.price, checkedToday: true } : item;
    }),
  });
}

test('updates 5 prices without typing and saves them at once', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ [`PUT ${storePath('/daily-prices')}`]: (r) => saved(r.postDataJSON()) }));
  await page.goto('/pedagang/produk/harga');
  await expect(page.getByRole('heading', { level: 1, name: 'Harga hari ini' })).toBeVisible();
  await expect(page.getByText('Senin, 7 Desember')).toBeVisible();
  await expect(page.getByText('Sudah dicek', { exact: true }).locator('..')).toContainText('1');
  await expect(page.getByText('dari 5 barang hari ini')).toBeVisible();

  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
  await expect(row('Bawang merah')).toContainText('Kemarin Rp36.000 · per kg');
  await expect(row('Bawang merah')).toContainText('Belum dicek');
  await expect(row('Cabai rawit')).toContainText('Naik');

  await page.getByRole('button', { name: /naikkan harga Bawang merah Rp1\.000/i }).click();
  await page.getByRole('button', { name: /naikkan harga Bawang merah Rp1\.000/i }).click();
  await page.getByRole('button', { name: /turunkan harga Cabai rawit Rp500/i }).click();
  await page.getByRole('button', { name: 'Harga Tomat sudah benar' }).click();
  await page.getByRole('button', { name: /turunkan harga Kangkung Rp500/i }).click();
  await page.getByRole('button', { name: /naikkan harga Wortel Rp500/i }).click();

  await expect(page.getByLabel('Harga Bawang merah hari ini, per kg')).toHaveValue('38.000');
  await expect(row('Bawang merah')).toContainText('Naik');
  await expect(row('Tomat')).toContainText('Sama');
  await expect(row('Kangkung')).toContainText('Turun');
  await expect(page.getByText('Sudah dicek', { exact: true }).locator('..')).toContainText('5');
  await expect(page.getByText('dari 5 barang hari ini')).toBeVisible();

  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page, 'body')).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/harga-hari-ini-360.png`, fullPage: true });

  await page.getByRole('button', { name: 'Simpan 5 harga' }).click();
  await expect(page.getByText('5 harga hari ini tersimpan.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Belum ada perubahan' })).toBeDisabled();
  expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
    items: [
      { productId: id(201), price: 38000 },
      { productId: id(202), price: 59500 },
      { productId: id(203), price: 14000 },
      { productId: id(204), price: 2500 },
      { productId: id(205), price: 12500 },
    ],
  });
});

test('a price can still be typed', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ [`PUT ${storePath('/daily-prices')}`]: (r) => saved(r.postDataJSON()) }));
  await page.goto('/pedagang/produk/harga');
  await page.getByLabel('Harga Wortel hari ini, per kg').fill('15500');
  await expect(page.getByLabel('Harga Wortel hari ini, per kg')).toHaveValue('15.500');
  await page.getByRole('button', { name: 'Simpan 1 harga' }).click();
  await expect(page.getByText('1 harga hari ini tersimpan.')).toBeVisible();
  expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ items: [{ productId: id(205), price: 15500 }] });
});

test('staff without permission to change prices only see them', async ({ page }) => {
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => staff(['produk.lihat']) }));
  await page.goto('/pedagang/produk/harga');
  await expect(page.getByText('Hanya lihat. Minta pemilik lapak memberi izin ubah harga.')).toBeVisible();
  await expect(page.getByRole('button', { name: /naikkan harga/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Simpan/ })).toHaveCount(0);
});

test('with no weighed or counted goods it explains and leads to adding one', async ({ page }) => {
  await mockApi(page, merchantRoutes({ [`GET ${storePath('/daily-prices')}`]: () => ({ date: '2026-12-07', items: [] }) }));
  await page.goto('/pedagang/produk/harga');
  await expect(page.getByText('Belum ada barang timbang atau satuan')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tambah barang' })).toBeVisible();
});

test('the clear button of the search is a full-size tap target once something is typed', async ({ page }) => {
  await mockApi(page, merchantRoutes());
  await page.goto('/pedagang/produk/harga');
  await page.getByLabel('Cari barang').fill('cabai');
  await expect(page.getByRole('button', { name: 'Hapus pencarian' })).toBeVisible();
  expect(await smallTargets(page, 'body')).toEqual([]);
});

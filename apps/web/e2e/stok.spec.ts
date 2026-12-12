import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import {
  PRODUCT, SCREENSHOTS, checkA11y, fail, id, me, merchantRoutes, mockApi, products, scrollWidth, smallTargets, staff, storePath,
} from './support/merchant';

const movements = apiSchema.stockMovementList.parse({
  items: [
    { id: id(301), kind: 'keluar', quantity: '-2', reason: null, orderNumber: '12', recordedByName: null, createdAt: '2026-12-07T02:10:00.000Z' },
    { id: id(302), kind: 'masuk', quantity: '5', reason: 'Stok awal', orderNumber: null, recordedByName: 'Bu Sri', createdAt: '2026-12-06T01:00:00.000Z' },
  ],
  nextCursor: null,
});

/** Goods in without a price exists on Pemula only; where purchasing exists it goes through Kulakan. */
const stockRoutes = (overrides = {}) => merchantRoutes({
  'GET /v1/me': () => me({ plan: 'pemula' }),
  [`GET ${storePath(`/products/${PRODUCT.sabun}/stock-movements`)}`]: () => movements,
  [`GET ${storePath(`/products/${PRODUCT.cabai}/stock-movements`)}`]: () => ({ items: [], nextCursor: null }),
  ...overrides,
});

test('shows stock and history, and the owner records damaged goods with a ready reason', async ({ page }) => {
  const calls = await mockApi(page, stockRoutes({
    [`POST ${storePath('/stock-adjustments')}`]: () => ({
      status: 201,
      body: {
        stock: '2',
        movement: { id: id(303), kind: 'rusak', quantity: '-1', reason: 'Kedaluwarsa', orderNumber: null, recordedByName: 'Bu Sri', createdAt: '2026-12-07T03:00:00.000Z' },
      },
    }),
  }));
  await page.goto(`/pedagang/produk/${PRODUCT.sabun}`);
  await expect(page.getByText('Stok sekarang', { exact: true })).toBeVisible();
  await expect(page.getByText('3 pcs', { exact: true })).toBeVisible();
  await expect(page.getByText('Pesanan #12')).toBeVisible();
  await expect(page.getByText('−2 pcs')).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/stok-barang-360.png`, fullPage: true });

  await page.getByRole('button', { name: 'Ubah stok' }).click();
  const sheet = page.locator('#ubah-stok').locator('..');
  await expect(sheet.getByRole('radio', { name: 'Rusak' })).toBeChecked();
  await sheet.getByRole('button', { name: 'Tambah 1 pcs' }).click();
  await expect(sheet.getByText('Stok jadi 2 pcs')).toBeVisible();
  await sheet.getByRole('button', { name: 'Kedaluwarsa' }).click();
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/stok-ubah-360.png` });
  await sheet.getByRole('button', { name: 'Simpan perubahan stok' }).click();

  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Tersimpan. Stok sekarang 2 pcs.')).toBeVisible();
  await expect(page.getByText('−1 pcs')).toBeVisible();
  const post = calls.find((c) => c.method === 'POST');
  expect(post?.body).toEqual({ productId: PRODUCT.sabun, kind: 'rusak', quantity: '1', reason: 'Kedaluwarsa' });
  expect(post?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
});

test('a retry after a dropped connection reuses the same key', async ({ page }) => {
  let attempts = 0;
  const calls = await mockApi(page, stockRoutes({
    [`POST ${storePath('/stock-adjustments')}`]: () => {
      attempts += 1;
      return attempts === 1
        ? fail(503, 'server_bermasalah', 'Server sedang bermasalah. Coba lagi sebentar lagi.')
        : { status: 201, body: { stock: '0', movement: null } };
    },
  }));
  await page.goto(`/pedagang/produk/${PRODUCT.sabun}`);
  await page.getByRole('button', { name: 'Ubah stok' }).click();
  const sheet = page.locator('#ubah-stok').locator('..');
  await sheet.getByRole('radio', { name: 'Hitung ulang' }).check();
  await sheet.getByLabel('Jumlah di rak sekarang').fill('3');
  await sheet.getByRole('textbox', { name: 'Alasan' }).fill('Hitung rak');
  await sheet.getByRole('button', { name: 'Simpan perubahan stok' }).click();
  await expect(sheet.getByText('Server sedang bermasalah. Coba lagi sebentar lagi.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Simpan perubahan stok' }).click();
  await expect(page.getByText('Jumlahnya sudah cocok, tidak ada perubahan.')).toBeVisible();
  const keys = calls.filter((c) => c.method === 'POST').map((c) => c.headers['idempotency-key']);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
    productId: PRODUCT.sabun, kind: 'penyesuaian', countedQuantity: '3', reason: 'Hitung rak',
  });
});

test('fractions only for weighed goods', async ({ page }) => {
  const tracked = {
    ...products,
    items: products.items.map((p) => (p.id === PRODUCT.cabai ? { ...p, photoId: null, tracksStock: true, stock: '2.5' } : p)),
  };
  const calls = await mockApi(page, stockRoutes({
    [`GET ${storePath('/products')}`]: () => tracked,
    [`POST ${storePath('/stock-adjustments')}`]: () => ({ status: 201, body: { stock: '1.25', movement: null } }),
  }));
  await page.goto(`/pedagang/produk/${PRODUCT.cabai}`);
  await expect(page.getByText('2,5 kg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ubah stok' }).click();
  const sheet = page.locator('#ubah-stok').locator('..');
  await sheet.getByRole('radio', { name: 'Rusak' }).check();
  await sheet.getByLabel('Jumlah rusak atau hilang').fill('1,25');
  await expect(sheet.getByText('Stok jadi 1,25 kg')).toBeVisible();
  await sheet.getByRole('button', { name: 'Kedaluwarsa' }).click();
  await sheet.getByRole('button', { name: 'Simpan perubahan stok' }).click();
  await expect(sheet).toHaveCount(0);
  expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ kind: 'rusak', quantity: '1.25' });

  // Packaged goods refuse a fraction before anything is sent.
  await page.goto(`/pedagang/produk/${PRODUCT.sabun}`);
  await page.getByRole('button', { name: 'Ubah stok' }).click();
  await page.locator('#ubah-stok').getByLabel('Jumlah rusak atau hilang').fill('1,5');
  await page.locator('#ubah-stok').getByRole('button', { name: 'Kedaluwarsa' }).click();
  await page.locator('#ubah-stok').getByRole('button', { name: 'Simpan perubahan stok' }).click();
  await expect(page.locator('#ubah-stok').getByText('Jumlah harus angka bulat')).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
});

test('staff see stock and history but cannot change it', async ({ page }) => {
  await mockApi(page, stockRoutes({ 'GET /v1/me': () => staff(['produk.lihat', 'stok.lihat']) }));
  await page.goto(`/pedagang/produk/${PRODUCT.sabun}`);
  await expect(page.getByText('Stok sekarang', { exact: true })).toBeVisible();
  await expect(page.getByText('Riwayat stok')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ubah stok' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ubah barang' })).toHaveCount(0);
});

test('products without stock tracking say so', async ({ page }) => {
  await mockApi(page, stockRoutes());
  await page.goto(`/pedagang/produk/${PRODUCT.cabai}`);
  await expect(page.getByText('Stok barang ini tidak dicatat.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ubah stok' })).toHaveCount(0);
});

test('where purchasing exists, goods in is not offered and the sheet points to Kulakan; the low-stock label shows', async ({ page }) => {
  await mockApi(page, stockRoutes({ 'GET /v1/me': () => me({ plan: 'pedagang' }) }));
  await page.goto(`/pedagang/produk/${PRODUCT.sabun}`);
  await expect(page.getByText('Stok menipis')).toBeVisible();
  await page.getByRole('button', { name: 'Ubah stok' }).click();
  const sheet = page.locator('#ubah-stok').locator('..');
  await expect(sheet.getByRole('radio', { name: 'Barang masuk' })).toHaveCount(0);
  await expect(sheet.getByRole('radio', { name: 'Rusak' })).toBeChecked();
  await expect(sheet.getByRole('link', { name: 'Kulakan' })).toHaveAttribute('href', '/pedagang/kulakan');
});

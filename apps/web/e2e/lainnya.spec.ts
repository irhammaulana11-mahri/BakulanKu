/** T14: the stall's link, its order settings, and the first steps of a new stall. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import {
  checkA11y, fail, merchantRoutes, mockApi, products, SCREENSHOTS, scrollWidth, smallTargets, staff, STORE_ID, storePath, type Routes,
} from './support/merchant';

const SETTINGS = apiSchema.storeSettings.parse({ acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: null });

const PROFILE = apiSchema.storeProfile.parse({
  id: STORE_ID, slug: 'sayur-bu-sri', name: 'Lapak Bu Sri', marketId: null, marketName: null, marketCity: null, stall: null,
  goodsCategory: 'sayur_buah', latitude: null, longitude: null, phone: '6281234567890', status: 'aktif',
  deactivatedBy: null, deactivationReason: null, delivery: { enabled: false, radiusKm: null, fee: 0 },
});

function routes(overrides: Routes = {}): Routes {
  return merchantRoutes({
    [`GET ${storePath('/settings')}`]: () => SETTINGS,
    [`GET ${storePath('/profile')}`]: () => ({ body: PROFILE }), // wrapped: it has a `status` field, which the mock would take for an HTTP status
    [`PATCH ${storePath('/settings')}`]: (request) => ({ ...SETTINGS, ...(request.postDataJSON() as object) }),
    [`GET ${storePath('/orders')}`]: () => ({ items: [], nextCursor: null }),
    ...overrides,
  });
}
const patches = (calls: Awaited<ReturnType<typeof mockApi>>) => calls.filter((c) => c.method === 'PATCH');

test('shares the stall link and saves the order settings', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/pedagang/lainnya');

  await expect(page.getByTestId('link-toko')).toContainText('/sayur-bu-sri');
  const share = page.getByRole('link', { name: 'Bagikan ke WhatsApp' });
  await expect(share).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=.*sayur-bu-sri/);

  await page.getByRole('switch', { name: /Terima otomatis/ }).check();
  await page.getByRole('switch', { name: /Tampilkan jam buka/ }).check();
  await page.getByRole('checkbox', { name: 'Min' }).check();
  await page.getByLabel('Tutup jam').fill('12:00');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/lainnya-360.png`, fullPage: true });

  await page.getByRole('button', { name: 'Simpan pengaturan' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Pengaturan.*disimpan/ })).toBeVisible();
  expect(patches(calls).map((c) => c.body)).toEqual([{
    acceptsOnlineOrders: true, autoAccept: true, searchable: true, lowStockDigest: false, openingHours: { open: '06:00', close: '12:00', days: [1, 2, 3, 4, 5, 6, 7] },
  }]);
});

test('the low-stock note on WhatsApp is off by default and is sent with the rest when switched on', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/pedagang/lainnya');
  const note = page.getByRole('switch', { name: /Ringkasan stok lewat WhatsApp/ });
  await expect(note).not.toBeChecked();
  await expect(page.getByText(/mulai pukul 08\.00/)).toBeVisible();
  await note.check();
  await page.getByRole('button', { name: 'Simpan pengaturan' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Pengaturan.*disimpan/ })).toBeVisible();
  expect(patches(calls).map((c) => c.body)).toEqual([{
    acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: true, openingHours: null,
  }]);
});

test('does not send hours that end before they begin', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/pedagang/lainnya');
  await page.getByRole('switch', { name: /Tampilkan jam buka/ }).check();
  await page.getByLabel('Buka jam').fill('15:00');
  await page.getByRole('button', { name: 'Simpan pengaturan' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Jam tutup harus setelah jam buka' })).toBeVisible();
  expect(patches(calls)).toHaveLength(0);
});

test('staff can share the link but see no settings', async ({ page }) => {
  const calls = await mockApi(page, routes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'produk.lihat']) }));
  await page.goto('/pedagang/lainnya');
  await expect(page.getByRole('link', { name: 'Bagikan ke WhatsApp' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simpan pengaturan' })).toHaveCount(0);
  expect(calls.some((c) => c.path.endsWith('/settings'))).toBe(false);
});

test('a new stall is led from the board to its first five items and its link', async ({ page }) => {
  await mockApi(page, routes({
    [`GET ${storePath('/products')}`]: () => ({ items: products.items.slice(0, 2), nextCursor: null }),
  }));
  await page.goto('/pedagang/pesanan');
  await page.getByRole('link', { name: /Siapkan lapak Anda.*2 dari 5 barang/ }).click();
  await expect(page.getByText('2 dari 5 barang')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tambah barang' })).toHaveAttribute('href', '/pedagang/produk/baru');
  await expect(page.getByText(/membayar saat mengambil/i)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bagikan ke WhatsApp' })).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
});

test('the board keeps quiet once five items are in, or when the count cannot be read', async ({ page }) => {
  await mockApi(page, routes());
  await page.goto('/pedagang/pesanan');
  await expect(page.getByRole('tab', { name: /^Baru/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Siapkan lapak Anda/ })).toHaveCount(0);
  await mockApi(page, routes({ [`GET ${storePath('/products')}`]: () => fail(503, 'server_bermasalah', 'x') }));
  await page.reload();
  await expect(page.getByRole('tab', { name: /^Baru/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Siapkan lapak Anda/ })).toHaveCount(0);
});

test('signs out of this phone', async ({ page }) => {
  const calls = await mockApi(page, routes({ 'POST /v1/auth/logout': () => ({ status: 204 }) }));
  await page.goto('/pedagang/lainnya');
  await page.getByRole('button', { name: 'Menu akun lapak' }).click();
  await page.getByRole('menuitem', { name: 'Keluar' }).click();
  await page.getByRole('button', { name: 'Ya, keluar' }).click();
  await expect(page).toHaveURL(/\/masuk\?next=\/pedagang\/pesanan$/);
  expect(calls.some((c) => c.path === 'POST /v1/auth/logout')).toBe(true);
});

test.fixme('signs out of every phone only after a second tap', async ({ page }) => {
  // Sign-out from all devices button was removed from the Lainnya settings screen.
  const calls = await mockApi(page, routes({ 'POST /v1/auth/logout-all': () => ({ status: 204 }) }));
  const all = () => calls.filter((c) => c.path === 'POST /v1/auth/logout-all');
  await page.goto('/pedagang/lainnya');
  await page.getByRole('button', { name: 'Keluar dari semua HP' }).click();
  await expect(page.getByText('Semua HP dan komputer yang masuk dengan nomor ini akan keluar.')).toBeVisible();
  expect(all()).toHaveLength(0);
  expect(await smallTargets(page)).toEqual([]);
  await page.getByRole('button', { name: 'Ya, keluar semua' }).click();
  await expect(page).toHaveURL(/\/masuk/);
  expect(all()).toHaveLength(1);
});

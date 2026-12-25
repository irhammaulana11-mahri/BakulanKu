/** UIR-06 / W-12: every main merchant screen explains a failed load in Indonesian, offers a retry, and keeps the layout. */
import { expect, test } from '@playwright/test';
import { SCREENSHOTS, fail, mockApi, me, merchantRoutes, storePath, scrollWidth, type Routes } from './support/merchant';

test.use({ serviceWorkers: 'block', viewport: { width: 360, height: 740 } });

const SCREENS = [
  '/pedagang/dashboard', '/pedagang/pesanan', '/pedagang/produk', '/pedagang/kas', '/pedagang/kasir', '/pedagang/kulakan',
  '/pedagang/opname', '/pedagang/laporan-stok', '/pedagang/bon', '/pedagang/tim', '/pedagang/lainnya',
];

/** Only /me works; every other call answers 500, like a server that is down. */
const serverDown = (): Routes => new Proxy({ 'GET /v1/me': () => me() } as Routes, {
  get: (target, key: string) => target[key] ?? (() => fail(500, 'galat_server', 'Terjadi masalah di server. Coba lagi sebentar.')),
  has: () => true,
});

for (const path of SCREENS) {
  test(`${path}: a failed load says so in Indonesian, offers a retry, and fits 360px`, async ({ page }) => {
    await mockApi(page, serverDown());
    await page.goto(path);
    const main = page.locator('main').first();
    await expect(main.getByText('Gagal memuat').first()).toBeVisible();
    await expect(main.getByRole('button', { name: 'Coba lagi' }).first()).toBeVisible();
    await expect(main).not.toContainText(/undefined|NaN|\[object|Internal Server/);
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    await page.screenshot({ path: `${SCREENSHOTS}/state-error-${path.split('/').pop()}-360.png` });
  });
}

test('orders: while the list is unknown the board says so, never "no new orders" and zeros', async ({ page }) => {
  await mockApi(page, serverDown());
  await page.goto('/pedagang/pesanan');
  await expect(page.getByText('Daftar pesanan belum termuat')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Tidak ada pesanan baru');
  await expect(page.getByRole('button', { name: /Pesanan baru/ })).toContainText('–');
});

test('products: the retry button loads the list again and the error goes away', async ({ page }) => {
  let down = true;
  await mockApi(page, new Proxy(merchantRoutes(), {
    get: (target, key: string) => (key === `GET ${storePath('/products')}` && down ? () => fail(500, 'galat_server', 'Terjadi masalah di server. Coba lagi sebentar.') : target[key]),
    has: () => true,
  }));
  await page.goto('/pedagang/produk');
  await expect(page.getByText('Gagal memuat').first()).toBeVisible();
  down = false;
  await page.getByRole('button', { name: 'Coba lagi' }).first().click();
  await expect(page.getByText('Cabai rawit').first()).toBeVisible();
  await expect(page.getByText('Gagal memuat')).toHaveCount(0);
});

test('a slow server shows a loading message, not an empty screen', async ({ page }) => {
  await mockApi(page, new Proxy(merchantRoutes(), {
    get: (target, key: string) => (key === `GET ${storePath('/products')}` ? async () => { await new Promise((r) => setTimeout(r, 1500)); return target[key]!(undefined as never); } : target[key]),
    has: () => true,
  }));
  await page.goto('/pedagang/produk');
  await expect(page.locator('main').getByText(/Memuat/).first()).toBeVisible();
  await expect(page.getByText('Cabai rawit').first()).toBeVisible();
});

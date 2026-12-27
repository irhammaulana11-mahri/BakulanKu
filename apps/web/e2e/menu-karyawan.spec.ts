/** The bottom bar and the drawer only list what the signed-in person can use. */
import { expect, test } from '@playwright/test';
import { merchantRoutes, mockApi, staff } from './support/merchant';

const EVERYDAY = ['pesanan.lihat', 'pesanan.proses', 'kasir.transaksi', 'produk.lihat', 'bon.lihat', 'stok.lihat', 'absensi.mandiri'] as const;
const bar = (page: import('@playwright/test').Page) => page.getByRole('navigation', { name: 'Menu utama' });

test('an everyday employee has no Kas tab, and the owner keeps it', async ({ page, browser }) => {
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => staff([...EVERYDAY]) }));
  await page.goto('/pedagang/dashboard');
  await expect(bar(page).getByRole('link', { name: 'Pesanan', exact: true })).toBeVisible();
  await expect(bar(page).getByRole('link', { name: 'Kas', exact: true })).toHaveCount(0);
  await expect(bar(page).getByRole('link')).toHaveCount(6);

  const owner = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await mockApi(owner, merchantRoutes());
  await owner.goto('/pedagang/dashboard');
  await expect(bar(owner).getByRole('link', { name: 'Kas', exact: true })).toBeVisible();
  await expect(bar(owner).getByRole('link')).toHaveCount(7);
  await owner.close();
});

test('an employee allowed to record spending keeps Kas; one without Kasir loses Kasir', async ({ page }) => {
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'produk.lihat', 'pengeluaran.catat']) }));
  await page.goto('/pedagang/dashboard');
  await expect(bar(page).getByRole('link', { name: 'Kas', exact: true })).toBeVisible();
  await expect(bar(page).getByRole('link', { name: 'Kasir', exact: true })).toHaveCount(0);
});

test('the drawer leaves out shortcuts an employee cannot use', async ({ page }) => {
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => staff([...EVERYDAY]) }));
  await page.goto('/pedagang/dashboard');
  await page.getByRole('button', { name: 'Buka menu lapak' }).click();
  const shortcuts = page.getByRole('navigation', { name: 'Submenu pedagang' });
  await expect(shortcuts.getByRole('link', { name: 'Ambil pesanan' })).toBeVisible();
  await expect(shortcuts.getByRole('link', { name: 'Kulakan' })).toHaveCount(0);
  await expect(shortcuts.getByRole('link', { name: 'Stok opname' })).toHaveCount(0);
});

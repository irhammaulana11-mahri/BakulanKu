/** W-05: the menus only lead to pages that work; unfinished pages stay reachable by link and say so. */
import { expect, test } from '@playwright/test';
import { checkA11y, merchantRoutes, mockApi, scrollWidth, smallTargets, storePath } from './support/merchant';

const merchant = () => merchantRoutes({ [`GET ${storePath('/orders')}`]: () => ({ items: [], nextCursor: null }) });

test.fixme('the merchant menu has no Kasir tab', async ({ page }) => {
  // Kasir is now an active tab in the merchant navigation menu.
  await mockApi(page, merchant());
  await page.goto('/pedagang/pesanan');
  const nav = page.getByRole('navigation', { name: 'Menu utama' });
  await expect(nav.getByRole('link')).toHaveText(['Pesanan', 'Produk', 'Kas', 'Lainnya']);
  await expect(nav.getByRole('link', { name: 'Kasir' })).toHaveCount(0);
});

test('the tab of the current page is marked, and only that one', async ({ page }) => {
  await mockApi(page, merchant());
  await page.goto('/pedagang/pesanan');
  const nav = page.getByRole('navigation', { name: 'Menu utama' });
  await expect(nav.getByRole('link', { name: 'Pesanan', exact: true })).toHaveAttribute('aria-current', 'page');
  for (const other of ['Dashboard', 'Kasir', 'Produk', 'Kas', 'Profil Saya', 'Lainnya']) {
    await expect(nav.getByRole('link', { name: other, exact: true })).not.toHaveAttribute('aria-current', 'page');
  }
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
});

test('a page below a tab keeps that tab marked', async ({ page }) => {
  await mockApi(page, merchant());
  await page.goto('/pedagang/produk/baru');
  const nav = page.getByRole('navigation', { name: 'Menu utama' });
  await expect(nav.getByRole('link', { name: 'Produk' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Pesanan' })).not.toHaveAttribute('aria-current', 'page');
});

test('a path that only starts with the same letters does not mark the tab', async ({ page }) => {
  await mockApi(page, merchant());
  await page.goto('/pedagang/kasir'); // not "/pedagang/kas"
  const nav = page.getByRole('navigation', { name: 'Menu utama' });
  await expect(nav.getByRole('link', { name: 'Kas', exact: true })).not.toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Kasir', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
});

test('the buyer has no menu bar while none of its tabs works', async ({ page }) => {
  await mockApi(page, {});
  await page.goto('/beranda');
  await expect(page.getByRole('navigation', { name: 'Menu utama' })).toHaveCount(0);
});

for (const [path, title, back] of [
  ['/beranda', 'Beranda', 'Kembali ke halaman awal'],
  ['/pesanan', 'Pesanan saya', 'Kembali ke halaman awal'],
  ['/bon', 'Bon saya', 'Kembali ke halaman awal'],
] as const) {
  test(`${path} still opens, says it is not available, and links back`, async ({ page }) => {
    await mockApi(page, merchant());
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(/belum tersedia/)).toBeVisible();
    await expect(page.getByRole('link', { name: back })).toBeVisible();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
  });
}

for (const [path, title, back] of [
  ['/akun', 'Akun', 'Kembali ke halaman awal'],
  ['/pedagang/kasir', 'Kasir', 'Kembali ke Pesanan'],
] as const) {
  test.fixme(`${path} still opens, says it is not available, and links back`, async ({ page }) => {
    // /akun and /pedagang/kasir are now implemented pages instead of unavailable placeholders.
    await mockApi(page, merchant());
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(/belum tersedia/)).toBeVisible();
    await expect(page.getByRole('link', { name: back })).toBeVisible();
  });
}

test.fixme('the back link goes to a page that exists', async ({ page }) => {
  // /pedagang/kasir is now implemented and no longer renders the unavailable back link.
  await mockApi(page, merchant());
  await page.goto('/pedagang/kasir');
  await page.getByRole('link', { name: 'Kembali ke Pesanan' }).click();
  await expect(page).toHaveURL(/\/pedagang\/pesanan$/);
});

test('the working merchant pages keep their menu', async ({ page }) => {
  await mockApi(page, merchant());
  for (const path of ['/pedagang/pesanan', '/pedagang/produk', '/pedagang/kas', '/pedagang/lainnya']) {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: 'Menu utama' })).toBeVisible();
  }
});

test('/koordinator is gone: it is no longer a page, and the name stays reserved so no store can take it', async ({ page }) => {
  await mockApi(page, merchant());
  await page.goto('/koordinator');
  await expect(page.getByText('Pedagang saya')).toHaveCount(0);
  await expect(page.getByText('Halaman koordinator belum tersedia.')).toHaveCount(0);
  await expect(page.getByText(/tidak ditemukan/i).first()).toBeVisible();
});

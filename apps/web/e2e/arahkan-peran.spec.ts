/**
 * A signed-in person is sent to the page of their role instead of being left on a page that is not for them:
 * the sign-in pages, and the pages of another role. The landing page only offers a link; it never forces anyone away.
 */
import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { fail, me, merchantRoutes, mockApi, STORE_ID } from './support/merchant';

test.use({ serviceWorkers: 'block' });

const NOT_SIGNED_IN = { 'GET /v1/me': () => fail(401, 'perlu_masuk', 'Silakan masuk.') };
const adminMe = () => apiSchema.meResponse.parse({
  user: { id: '00000000-0000-4000-8000-000000000901', name: 'Admin', phone: '6281200000001', isPlatformAdmin: true }, stores: [],
});
const buyerMe = () => ({ ...me(), stores: [] });
const hint = (page: import('@playwright/test').Page) => page.addInitScript(() => window.localStorage.setItem('bk_masuk', '1'));

test.describe('the sign-in pages', () => {
  test('send a signed-in owner to the stall, and follow ?next= to a page on this site only', async ({ page }) => {
    await mockApi(page, merchantRoutes());
    await page.goto('/masuk');
    await expect(page).toHaveURL(/\/pedagang\/pesanan$/);
    await page.goto('/masuk?next=/pedagang/produk');
    await expect(page).toHaveURL(/\/pedagang\/produk$/);
    await page.goto('/masuk?next=https://contoh.example/curi');
    await expect(page).toHaveURL(/\/pedagang\/pesanan$/);
  });

  test('send a signed-in admin to /admin, and leave a person who is not signed in on the form', async ({ page }) => {
    await mockApi(page, { 'GET /v1/me': adminMe, 'GET /v1/admin/totp': () => ({ verified: false }) });
    await page.goto('/masuk');
    await expect(page).toHaveURL(/\/admin$/);
    await mockApi(page, NOT_SIGNED_IN);
    await page.goto('/masuk');
    await expect(page.getByLabel('Nomor WhatsApp')).toBeVisible();
    await expect(page).toHaveURL(/\/masuk$/);
  });

  test('leave a buyer, who has no home page yet, on the form', async ({ page }) => {
    await mockApi(page, { 'GET /v1/me': buyerMe });
    await page.goto('/masuk');
    await expect(page.getByLabel('Nomor WhatsApp')).toBeVisible();
    await expect(page).toHaveURL(/\/masuk$/);
  });

  test('on the admin sign-in send only an admin on; an owner may still sign in as the admin', async ({ page }) => {
    await mockApi(page, merchantRoutes());
    await page.goto('/admin/masuk');
    await expect(page.getByRole('heading', { name: 'Masuk admin BakulanKu' })).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/masuk$/);
    await mockApi(page, { 'GET /v1/me': adminMe, 'GET /v1/admin/totp': () => ({ verified: false }) });
    await page.goto('/admin/masuk?next=/admin/pengaturan');
    await expect(page).toHaveURL(/\/admin\/pengaturan$/);
  });
});

test.describe('the pages of another role', () => {
  test('an owner who opens an admin address goes to the stall', async ({ page }) => {
    await mockApi(page, merchantRoutes());
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/pedagang\/pesanan$/);
  });

  test('an admin with no stall who opens a stall address goes to /admin; an admin who also runs a stall stays', async ({ page }) => {
    await mockApi(page, { 'GET /v1/me': adminMe, 'GET /v1/admin/totp': () => ({ verified: false }) });
    await page.goto('/pedagang/pesanan');
    await expect(page).toHaveURL(/\/admin$/);
    await mockApi(page, merchantRoutes({ 'GET /v1/me': () => ({ ...me(), user: { ...me().user, isPlatformAdmin: true } }) }));
    await page.goto('/pedagang/pesanan');
    await expect(page).toHaveURL(/\/pedagang\/pesanan$/);
    expect(STORE_ID).toBeTruthy();
  });
});

test.describe('the landing page', () => {
  test('offers "Buka lapak" on a device that signed in before, and never moves the visitor', async ({ page }) => {
    await hint(page);
    await mockApi(page, merchantRoutes());
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Buka lapak' })).toHaveAttribute('href', '/pedagang/pesanan');
    await expect(page).toHaveURL(/\/$/);
  });

  test('offers "Buka admin" to an admin', async ({ page }) => {
    await hint(page);
    await mockApi(page, { 'GET /v1/me': adminMe });
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Buka admin' })).toHaveAttribute('href', '/admin');
  });

  test('keeps "Masuk" and makes no /v1/me request for a first-time visitor', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes());
    await page.goto('/');
    await expect(page.locator('header').getByRole('link', { name: 'Masuk', exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    expect(calls.filter((c) => c.path.endsWith('/v1/me'))).toEqual([]);
  });

  test('forgets the hint when the session is gone, and shows "Masuk"', async ({ page }) => {
    await hint(page);
    await mockApi(page, NOT_SIGNED_IN);
    await page.goto('/');
    await expect(page.locator('header').getByRole('link', { name: 'Masuk', exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.localStorage.getItem('bk_masuk'))).toBeNull();
  });
});

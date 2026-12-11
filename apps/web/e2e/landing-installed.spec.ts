/**
 * Opening the installed app (home-screen icon) lands on the landing page, `start_url` "/" (kept so Chrome does not treat
 * the installed app as a new one). A stall member who is already signed in goes on to the stall; everyone else, and
 * every ordinary browser visit, stays on the landing page and makes no extra request.
 */
import { expect, test, type Page } from '@playwright/test';
import { fail, me, merchantRoutes, mockApi } from './support/merchant';

const asInstalledApp = (page: Page) =>
  page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query.includes('display-mode: standalone') ? ({ ...original('(min-width: 0px)'), matches: true, media: query } as MediaQueryList) : original(query);
  });

test('the installed app opens the stall of a signed-in member', async ({ page }) => {
  await asInstalledApp(page);
  await mockApi(page, merchantRoutes());
  await page.goto('/');
  await expect(page).toHaveURL(/\/pedagang\/pesanan$/);
});

test('the installed app also opens the stall for staff', async ({ page }) => {
  await asInstalledApp(page);
  await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me({ role: 'karyawan' }) }));
  await page.goto('/');
  await expect(page).toHaveURL(/\/pedagang\/pesanan$/);
});

test('the installed app stays on the landing page when nobody is signed in', async ({ page }) => {
  await asInstalledApp(page);
  const calls = await mockApi(page, { 'GET /v1/me': () => fail(401, 'perlu_masuk', 'Silakan masuk.') });
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Daftar Gratis/ }).first()).toBeVisible();
  await expect.poll(() => calls.filter((c) => c.path.endsWith('/v1/me')).length).toBeGreaterThan(0);
  await expect(page).toHaveURL(/\/$/);
});

test('the installed app stays on the landing page for someone with no stall (a buyer)', async ({ page }) => {
  await asInstalledApp(page);
  const calls = await mockApi(page, { 'GET /v1/me': () => ({ ...me(), stores: [] }) });
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Daftar Gratis/ }).first()).toBeVisible();
  await expect.poll(() => calls.filter((c) => c.path.endsWith('/v1/me')).length).toBeGreaterThan(0);
  await expect(page).toHaveURL(/\/$/);
});

test('the installed app stays on the landing page, quietly, when the server fails or the signal is gone', async ({ page }) => {
  await asInstalledApp(page);
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 500, json: { error: { code: 'galat', message: 'Galat.' } } }));
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Daftar Gratis/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.unroute('**/api/v1/me');
  await page.route('**/api/v1/me', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('link', { name: /Daftar Gratis/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('an ordinary browser visit is left alone and asks nothing about the session', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes());
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Daftar Gratis/ }).first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(calls.filter((c) => c.path.endsWith('/v1/me'))).toEqual([]);
  await expect(page).toHaveURL(/\/$/);
});

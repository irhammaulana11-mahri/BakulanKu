/** Who is signed in is asked once per merchant page load, not once by the header and once by the page. */
import { expect, test } from '@playwright/test';
import { fail, mockApi, me, merchantRoutes } from './support/merchant';

test.use({ serviceWorkers: 'block', viewport: { width: 360, height: 740 } });

const meCalls = (calls: { path: string }[]) => calls.filter((c) => c.path === 'GET /v1/me').length;

for (const path of ['/pedagang/pesanan', '/pedagang/produk', '/pedagang/kas']) {
  test(`${path}: signed in, /me is requested once`, async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes());
    await page.goto(path);
    await expect(page.locator('main').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(meCalls(calls)).toBe(1);
  });
}

test('/pedagang/pesanan: with a session that has ended, /me is requested once and the sign-in notice shows', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => fail(401, 'perlu_masuk', 'Silakan masuk dulu.') }));
  await page.goto('/pedagang/pesanan');
  await page.waitForLoadState('networkidle');
  expect(meCalls(calls)).toBe(1);
  await expect(page.getByRole('link', { name: /Masuk/ }).first()).toBeVisible();
});

test('moving between merchant pages shows the same signed-in user without breaking', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me() }));
  await page.goto('/pedagang/pesanan');
  await page.waitForLoadState('networkidle');
  const before = meCalls(calls);
  await page.getByRole('link', { name: 'Produk' }).first().click();
  await expect(page).toHaveURL(/\/pedagang\/produk/);
  await page.waitForLoadState('networkidle');
  expect(meCalls(calls) - before).toBeLessThanOrEqual(1);
});

/** Who is signed in is asked once per merchant page load, not once by the header and once by the page. */
import { expect, test, type Page } from '@playwright/test';
import { fail, mockApi, me, merchantRoutes } from './support/merchant';

test.use({ serviceWorkers: 'block', viewport: { width: 360, height: 740 } });

const meCalls = (calls: { path: string }[]) => calls.filter((c) => c.path === 'GET /v1/me').length;

/** Waits until the page has asked at least once (hydration can be late on a busy machine), then until it is quiet. */
async function settled(page: Page, calls: { path: string }[]) {
  await expect.poll(() => meCalls(calls)).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle');
}

for (const path of ['/pedagang/pesanan', '/pedagang/produk', '/pedagang/kas']) {
  test(`${path}: signed in, /me is requested once`, async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes());
    await page.goto(path);
    await settled(page, calls);
    expect(meCalls(calls)).toBe(1);
  });
}

test('/pedagang/pesanan: with a session that has ended, /me is requested once and the sign-in notice shows', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => fail(401, 'perlu_masuk', 'Silakan masuk dulu.') }));
  await page.goto('/pedagang/pesanan');
  await settled(page, calls);
  expect(meCalls(calls)).toBe(1);
  await expect(page.getByRole('link', { name: /Masuk/ }).first()).toBeVisible();
});

test('moving between merchant pages shows the same signed-in user without breaking', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me() }));
  await page.goto('/pedagang/pesanan');
  await settled(page, calls);
  const before = meCalls(calls);
  await page.getByRole('link', { name: 'Produk' }).first().click();
  await expect(page).toHaveURL(/\/pedagang\/produk/);
  await page.waitForLoadState('networkidle');
  expect(meCalls(calls) - before).toBeLessThanOrEqual(1);
});

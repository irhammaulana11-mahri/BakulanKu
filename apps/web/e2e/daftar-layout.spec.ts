import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok } from './mock-api';

test.use({ serviceWorkers: 'block' });

const routes = {
  'GET /v1/markets': () => ok(apiSchema.marketList, { items: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Pasar Legi', city: 'Solo' }] }),
  'GET /v1/support-contact': () => ok(apiSchema.supportContact, { phone: '+6281234567890', appName: null, description: null, email: null }),
};

test('desktop: title and steps on the left, the form on the right, and it keeps the layout down to a laptop', async ({ page }) => {
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page, routes);
    await page.goto('/daftar');
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    const form = await page.getByLabel('Nama toko').boundingBox();
    const steps = await page.getByRole('heading', { level: 2, name: 'Tunggu verifikasi' }).boundingBox();
    expect(title!.x + title!.width).toBeLessThanOrEqual(form!.x);
    expect(steps!.x + steps!.width).toBeLessThanOrEqual(form!.x);
    expect(form!.y).toBeLessThan(900); // the form is in view without scrolling
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  }
  await page.screenshot({ path: `${SCREENSHOTS}/daftar-desktop-1024.png`, fullPage: true });
});

for (const [name, width] of [['tablet', 768], ['phone', 360]] as const) {
  test(`${name}: one column in reading order (title, form, steps), no sideways scroll, targets of 48px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page, routes);
    await page.goto('/daftar');
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    const form = await page.getByLabel('Nama toko').boundingBox();
    const steps = await page.getByRole('heading', { level: 2, name: 'Daftar', exact: true }).boundingBox();
    expect(title!.y).toBeLessThan(form!.y);
    expect(form!.y).toBeLessThan(steps!.y);
    expect(Math.abs(title!.x - form!.x)).toBeLessThanOrEqual(width * 0.1);
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
    expect((await targetSizes(page, 'main')).filter((s) => s.height < 48)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/daftar-${name}-${width}.png`, fullPage: true });
  });
}

test('the page has its own header with a way back home and to sign in', async ({ page }) => {
  await mockApi(page, routes);
  await page.goto('/daftar');
  await expect(page.getByRole('banner').getByRole('link', { name: 'BakulanKu' })).toHaveAttribute('href', '/');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/masuk');
});

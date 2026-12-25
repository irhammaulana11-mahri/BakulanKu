/** UIR-05: admin page headers stay readable at 360px (the title used to break one letter per line). */
import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { mockApi, ok, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block', viewport: { width: 360, height: 740 } });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const base = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
};

for (const [path, title] of [
  ['/admin/ringkasan', 'Dashboard Platform'],
  ['/admin/verifikasi', 'Verifikasi Pedagang'],
  ['/admin/toko', 'Manajemen Toko'],
] as const) {
  test(`${path}: the title fits in at most two lines, and the page does not scroll sideways`, async ({ page }) => {
    await mockApi(page, base);
    await page.goto(path);
    const h1 = page.getByRole('heading', { level: 1, name: title });
    await expect(h1).toBeVisible();
    await page.waitForLoadState('networkidle');
    // Measure font size and height in one step and retry: under load the page can re-render between two separate reads.
    await expect.poll(async () => h1.evaluate((el) => {
      const lineHeight = parseFloat(getComputedStyle(el).fontSize) * 1.5;
      return el.getBoundingClientRect().height <= lineHeight * 2 + 2;
    }), { message: 'title is stacked in a narrow column' }).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
}

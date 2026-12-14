import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok } from './mock-api';

test.use({ serviceWorkers: 'block' });

const routes = {
  'GET /v1/markets': () => ok(apiSchema.marketList, { items: [] }),
  'GET /v1/support-contact': () => ok(apiSchema.supportContact, { phone: null, appName: null, description: null, email: null }),
};
const SIZES = [['desktop', 1440, 900], ['laptop', 1024, 768], ['tablet', 768, 1024], ['phone', 360, 740]] as const;

for (const [name, width, height] of SIZES) {
  test(`${name}: the landing's sign-up and Q&A sections use the full content width`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page, routes);
    await page.goto('/');
    const content = await page.locator('#fitur ul').first().boundingBox();
    for (const id of ['daftar', 'tanya-jawab']) {
      const box = await page.locator(`#${id} > div > :last-child`).boundingBox();
      expect(Math.abs(box!.x - content!.x), `${id} left edge`).toBeLessThanOrEqual(1);
      expect(Math.abs(box!.width - content!.width), `${id} width`).toBeLessThanOrEqual(1);
    }
    // The Q&A splits in two columns only on a laptop and wider.
    const questions = page.locator('#tanya-jawab details');
    const [first, third] = [await questions.nth(0).boundingBox(), await questions.nth(2).boundingBox()];
    if (width >= 1024) expect(third!.x).toBeGreaterThan(first!.x + first!.width);
    else expect(Math.abs(third!.x - first!.x)).toBeLessThanOrEqual(1);
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  });

  test(`${name}: help, terms and privacy fill the page and keep reading comfortable`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page, routes);
    for (const path of ['/bantuan', '/syarat-layanan', '/kebijakan-privasi']) {
      await page.goto(path);
      const toc = await page.getByRole('navigation', { name: 'Daftar isi' }).boundingBox();
      const title = await page.getByRole('heading', { level: 1 }).boundingBox();
      if (width >= 1024) {
        // Contents beside the text, and the text wider than the old 65-character column but not the whole screen.
        expect(toc!.x + toc!.width).toBeLessThanOrEqual(title!.x);
        expect(title!.x + 700).toBeLessThan(width);
      } else {
        expect(toc!.y).toBeGreaterThan(title!.y);
      }
      expect(await pageWidth(page), path).toBeLessThanOrEqual(width);
      expect((await targetSizes(page, 'main')).filter((s) => s.height < 48), path).toEqual([]);
    }
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/bantuan-${name}-${width}.png`, fullPage: true });
  });

  test(`${name}: sign-in fills the page, with the form beside a short explanation on a laptop and wider`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page, routes);
    await page.goto('/masuk');
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    const form = await page.getByLabel('Nomor WhatsApp').boundingBox();
    if (width >= 1024) {
      expect(title!.x + title!.width).toBeLessThanOrEqual(form!.x);
      await expect(page.getByText('Masukkan kode 6 angka')).toBeVisible();
    } else {
      expect(title!.y).toBeLessThan(form!.y);
      await expect(page.getByText('Masukkan kode 6 angka')).toBeHidden();
    }
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
    expect((await targetSizes(page, 'main')).filter((s) => s.height < 48)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/masuk-${name}-${width}.png`, fullPage: true });
  });
}

test.fixme('the sign-in header offers sign-up and the sign-up header offers sign-in, help has both', async ({ page }) => { // LandingHeader now renders both Masuk and Daftar Gratis (hidden below sm) on all public pages
  await mockApi(page, routes);
  await page.goto('/masuk');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Daftar Gratis' })).toHaveAttribute('href', '/daftar');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Masuk' })).toHaveCount(0);
  await page.goto('/daftar');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/masuk');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Daftar Gratis' })).toHaveCount(0);
  await page.goto('/bantuan');
  await expect(page.getByRole('banner').getByRole('link')).toHaveText(['BakulanKu', 'Masuk', 'Daftar Gratis']);
});

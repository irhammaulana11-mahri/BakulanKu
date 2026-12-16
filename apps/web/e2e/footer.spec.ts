import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, headingLevels, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused } from './mock-api';

test.use({ serviceWorkers: 'block' });

const markets = { 'GET /v1/markets': () => ok(apiSchema.marketList, { items: [] }) };
const withPhone = (phone: string | null, profile: { appName?: string; description?: string; email?: string } = {}) => ({
  ...markets,
  'GET /v1/support-contact': () => ok(apiSchema.supportContact, { phone, appName: profile.appName ?? null, description: profile.description ?? null, email: profile.email ?? null }),
});

for (const [name, width, height, columns] of [['desktop', 1440, 900, 4], ['tablet', 768, 1024, 2], ['phone', 360, 740, 1]] as const) {
  test(`${name}: the footer has its columns, a WhatsApp chat and the copyright bar, without sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page, withPhone('+6281234567890'));
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('heading', { level: 2 })).toHaveText(['Menu cepat', 'Informasi', 'Kontak kami']);
    await expect(footer.getByRole('navigation', { name: 'Informasi' }).getByRole('link')).toHaveText(['Bantuan', 'Pasang aplikasi', 'Syarat layanan', 'Kebijakan privasi']);
    const chat = footer.getByRole('link', { name: 'Chat WhatsApp' });
    await expect(chat).toHaveAttribute('href', /^https:\/\/wa\.me\/6281234567890\?text=/);
    await expect(footer).toContainText(`© ${new Date().getFullYear()} BakulanKu`);

    // Columns: the number of distinct left edges among the four column blocks.
    const lefts = await footer.getByRole('heading', { level: 2 }).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
    expect(new Set(lefts).size).toBe(columns === 4 ? 3 : columns === 2 ? 2 : 1);
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
    expect((await targetSizes(page, 'footer')).filter((s) => s.height < 48)).toEqual([]);
    await checkA11y(page);
    await footer.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/footer-${name}-${width}.png` });
  });
}

test('the quick links reach the landing sections and the sign-up page', async ({ page }) => {
  await mockApi(page, withPhone(null));
  await page.goto('/bantuan');
  const quick = page.getByRole('contentinfo').getByRole('navigation', { name: 'Menu cepat' });
  await expect(quick.getByRole('link')).toHaveText(['Beranda', 'Cara kerja', 'Fitur', 'Harga', 'Tanya jawab', 'Cari lapak', 'Lacak pesanan', 'Daftar', 'Masuk']);
  await quick.getByRole('link', { name: 'Harga' }).click();
  await expect(page).toHaveURL(/\/#harga$/);
  await page.getByRole('contentinfo').getByRole('link', { name: 'Daftar', exact: true }).click();
  await expect(page).toHaveURL(/\/daftar$/);
});

test('without a number the footer offers the help page and shows no placeholder or chat button', async ({ page }) => {
  await mockApi(page, withPhone(null));
  await page.goto('/syarat-layanan');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Buka halaman bantuan' })).toBeVisible();
  await expect(footer.getByRole('link', { name: 'Chat WhatsApp' })).toHaveCount(0);
  await expect(footer).not.toContainText('«');
  await expect(footer.getByRole('navigation', { name: 'Informasi' }).getByRole('link', { name: 'Syarat layanan' })).toHaveAttribute('aria-current', 'page');
});

test('a footer that cannot read the number still renders', async ({ page }) => {
  await mockApi(page, { ...markets, 'GET /v1/support-contact': () => refused(500, 'galat', 'Terjadi kesalahan.') });
  await page.goto('/bantuan');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Buka halaman bantuan' })).toBeVisible();
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Chat WhatsApp' })).toHaveCount(0);
});

test('every heading level follows the one before it, footer included', async ({ page }) => {
  await mockApi(page, withPhone(null));
  for (const path of ['/', '/daftar', '/bantuan']) {
    await page.goto(path);
    const levels = await headingLevels(page);
    levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0), `${path} heading ${i}`).toBeLessThanOrEqual(1));
  }
});

test('shows the app name, description and PIC e-mail the admin set, in the footer and the copyright line', async ({ page }) => {
  await mockApi(page, withPhone('+6281234567890', { appName: 'Bakulan Pasar', description: 'Aplikasi untuk lapak pasar tradisional.', email: 'pic@contoh.id' }));
  await page.goto('/bantuan');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Bakulan Pasar' })).toBeVisible();
  await expect(footer).toContainText('Aplikasi untuk lapak pasar tradisional.');
  await expect(footer.getByRole('link', { name: 'pic@contoh.id' })).toHaveAttribute('href', 'mailto:pic@contoh.id');
  await expect(footer).toContainText(`© ${new Date().getFullYear()} Bakulan Pasar. Seluruh hak dilindungi.`);
});

test('keeps its own words and leaves out the e-mail when the admin set nothing', async ({ page }) => {
  await mockApi(page, withPhone('+6281234567890'));
  await page.goto('/bantuan');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'BakulanKu', exact: true })).toBeVisible();
  await expect(footer).toContainText('Digitalisasi lapak dan toko kecil');
  await expect(footer.locator('a[href^="mailto:"]')).toHaveCount(0);
});

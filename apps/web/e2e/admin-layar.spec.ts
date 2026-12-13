/** W-06: the admin screens on five widths. Phones keep the card list; from 1024px there is a sidebar and a table. */
import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const registration = (n: number, storeName: string, status = 'menunggu_verifikasi') => ({
  id: uuid(100 + n), name: 'Sri Wahyuni', phone: `+62813000000${n}`, storeName, marketName: 'Pasar Legi', customMarketCity: null, isNewMarket: false,
  goodsCategory: 'sayur_buah', referralCode: null, status,
  otpVerifiedAt: '2026-12-07T01:05:00.000Z', createdAt: '2026-12-07T01:00:00.000Z',
  warnings: [], stall: 'B-12', location: null, hasPhoto: false,
});
const items = [registration(1, 'Sayur Bu Sri'), registration(2, 'Warung Pak Joko'), registration(3, 'Bumbu Mbak Rini')];
const routes = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
  'GET /v1/admin/merchant-registrations': (() => ok(apiSchema.adminRegistrationList, { items, nextCursor: null })) as Responder,
  'GET /v1/admin/settings': (() => ok(apiSchema.platformSettings, { supportPhone: null, appName: null, description: null, picEmail: null, updatedAt: '2026-12-07T01:00:00.000Z' })) as Responder,
  'GET /v1/admin/platform/prices': (() => ok(apiSchema.planPriceList, { items: [
    { plan: 'pedagang', cycle: 'bulanan', amount: 29000, updatedAt: null }, { plan: 'pedagang', cycle: 'tahunan', amount: null, updatedAt: null },
    { plan: 'juragan', cycle: 'bulanan', amount: 59000, updatedAt: null }, { plan: 'juragan', cycle: 'tahunan', amount: null, updatedAt: null },
  ] })) as Responder,
  'GET /v1/admin/platform/bank-account': (() => ok(apiSchema.platformBankAccount, { configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null })) as Responder,
};

const SIZES = [
  { width: 360, height: 740 }, { width: 390, height: 844 }, { width: 768, height: 1024 },
  { width: 1024, height: 768 }, { width: 1365, height: 800 },
] as const;

/** The Definition of Done at any width: no sideways scroll, targets of 48px, no axe violations. */
async function checkLayout(page: Page, width: number) {
  expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  const sizes = await targetSizes(page, 'body');
  expect(sizes.filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
  await checkA11y(page);
}

for (const size of SIZES) {
  const wide = size.width >= 1024;
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test(`the queue is ${wide ? 'a table beside a sidebar' : 'a list of cards under the menu'}`, async ({ page }) => {
      await mockApi(page, routes);
      await page.goto('/admin');
      await expect(page.getByRole('heading', { level: 1, name: 'Verifikasi pedagang' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Sayur Bu Sri/ })).toBeVisible();

      await expect(page.getByRole('navigation', { name: 'Menu admin' })).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'Pengaturan', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Menu profil admin' })).toHaveCount(1);
      if (wide) {
        await expect(page.getByRole('complementary')).toBeVisible();
        await expect(page.getByRole('table', { name: 'Pendaftaran pedagang' })).toBeVisible();
        await expect(page.getByRole('columnheader')).toHaveText(['Toko', 'Pendaftar', 'Pasar', 'Dagangan', 'Status', 'Daftar', 'Aksi']);
        await expect(page.getByRole('row')).toHaveCount(items.length + 1);
        // The phone number belongs in the detail, not in the table.
        await expect(page.getByRole('table')).not.toContainText('+62813');
      } else {
        await expect(page.getByRole('complementary')).toHaveCount(0);
        await expect(page.getByRole('table')).toHaveCount(0);
      }
      await checkLayout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-antrean-${size.width}.png`, fullPage: true });
    });

    test('a row opens the same detail and decisions still work', async ({ page }) => {
      await mockApi(page, routes);
      await page.goto('/admin');
      await page.getByRole('button', { name: /Warung Pak Joko/ }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText('+628130000002')).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Setujui' })).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Tolak pendaftaran' })).toBeVisible();
      await checkA11y(page);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-detail-${size.width}.png` });
    });

    test('the settings page fits and keeps its form', async ({ page }) => {
      await mockApi(page, routes);
      await page.goto('/admin/pengaturan');
      await expect(page.getByRole('heading', { level: 1, name: 'Pengaturan' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Verifikasi pedagang' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Simpan', exact: true })).toBeVisible();
      await checkLayout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-pengaturan-${size.width}.png`, fullPage: true });
    });
  });
}

/** W-07a UI: store and user directory for the platform admin, on a phone and on a wide screen. */
import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const owner = { id: uuid(20), name: 'Sri Wahyuni', phone: '0813*****001' };
const stores = [
  { id: uuid(10), slug: 'sayur-bu-sri', name: 'Sayur Bu Sri', marketName: 'Pasar Legi', status: 'aktif', plan: 'pedagang', owner, createdAt: '2026-12-07T01:00:00.000Z' },
  { id: uuid(11), slug: 'buah-segar', name: 'Buah Segar', marketName: null, status: 'nonaktif', plan: 'pemula', owner: null, createdAt: '2026-12-06T01:00:00.000Z' },
];
const detail = {
  ...stores[0], stall: 'Blok A 12', trialEndsAt: null, acceptsOnlineOrders: true, memberCount: 2, productCount: 14,
};
const user = { id: uuid(20), name: 'Sri Wahyuni', phone: '0813*****001', isPlatformAdmin: false, storeCount: 1, createdAt: '2026-12-07T01:00:00.000Z' };

const seen: string[] = [];
const routes = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
  'GET /v1/admin/stores': ((_r, url) => {
    seen.push(url.search);
    const q = url.searchParams.get('q');
    return ok(apiSchema.adminStoreList, { items: q ? [stores[0]!] : stores, nextCursor: null });
  }) as Responder,
  [`GET /v1/admin/stores/${stores[0]!.id}`]: (() => ok(apiSchema.adminStore, detail)) as Responder,
  'GET /v1/admin/users': (() => ok(apiSchema.adminUserList, { items: [user], nextCursor: null })) as Responder,
  [`GET /v1/admin/users/${user.id}`]: (() => ok(apiSchema.adminUser, {
    id: user.id, name: user.name, phone: user.phone, isPlatformAdmin: false, createdAt: user.createdAt,
    memberships: [{ storeId: stores[0]!.id, slug: 'sayur-bu-sri', storeName: 'Sayur Bu Sri', role: 'pemilik' }],
  })) as Responder,
};

async function layout(page: Page, width: number) {
  expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  expect((await targetSizes(page, 'body')).filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
  await checkA11y(page);
}

for (const size of [{ width: 360, height: 740 }, { width: 1365, height: 800 }] as const) {
  const wide = size.width >= 1024;
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test('lists stores, searches and opens a detail', async ({ page }) => {
      seen.length = 0;
      await mockApi(page, routes);
      await page.goto('/admin/toko');
      await expect(page.getByRole('heading', { level: 1, name: 'Toko' })).toBeVisible();
      await expect(page.getByRole('link', { name: /Sayur Bu Sri/ })).toBeVisible();
      await expect(page.getByRole('link', { name: /Buah Segar/ })).toBeVisible();
      if (wide) await expect(page.getByRole('table', { name: 'Daftar toko' })).toBeVisible();
      else await expect(page.getByRole('table')).toHaveCount(0);
      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-toko-${size.width}.png`, fullPage: true });

      await page.getByLabel('Cari toko').fill('sri');
      await expect(page.getByRole('link', { name: /Buah Segar/ })).toBeHidden();
      expect(seen.some((s) => s.includes('q=sri'))).toBe(true);

      await page.getByRole('link', { name: /Sayur Bu Sri/ }).first().click();
      await expect(page.getByRole('heading', { level: 2, name: 'Sayur Bu Sri' })).toBeVisible();
      await expect(page.getByText('14 produk')).toBeVisible();
      await expect(page.getByText('0813*****001')).toBeVisible();
      await expect(page.getByText('Data keuangan toko tidak ditampilkan')).toBeVisible();
      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-toko-detail-${size.width}.png`, fullPage: true });
    });

    test('lists users and shows the stores of one', async ({ page }) => {
      await mockApi(page, routes);
      await page.goto('/admin/pengguna');
      await expect(page.getByRole('link', { name: /Sri Wahyuni/ })).toBeVisible();
      await layout(page, size.width);
      await page.getByRole('link', { name: /Sri Wahyuni/ }).click();
      await expect(page.getByRole('link', { name: 'Sayur Bu Sri' })).toBeVisible();
      await expect(page.getByText('Pemilik', { exact: true })).toBeVisible();
      await layout(page, size.width);
    });
  });
}

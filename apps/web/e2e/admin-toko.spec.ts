/** W-07a UI: store and user directory for the platform admin, on a phone and on a wide screen. */
import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const owner = { id: uuid(20), name: 'Sri Wahyuni', phone: '0813*****001' };
const stores = [
  { id: uuid(10), slug: 'sayur-bu-sri', name: 'Sayur Bu Sri', marketName: 'Pasar Legi', status: 'aktif', plan: 'pedagang', owner, createdAt: '2026-12-07T01:00:00.000Z', rating: { average: null, count: 0 } },
  { id: uuid(11), slug: 'buah-segar', name: 'Buah Segar', marketName: null, status: 'nonaktif', plan: 'pemula', owner: null, createdAt: '2026-12-06T01:00:00.000Z', rating: { average: null, count: 0 } },
];
const detail = {
  ...stores[0], stall: 'Blok A 12', trialEndsAt: null, acceptsOnlineOrders: true, deactivatedBy: null, deactivationReason: null, delivery: { enabled: false, radiusKm: null, fee: 0 }, memberCount: 2, productCount: 14,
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
  [`GET /v1/admin/stores/${stores[0]!.id}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: null })) as Responder,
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
      await expect(page.getByRole('heading', { level: 1, name: 'Manajemen Toko' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Sayur Bu Sri/ }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Buah Segar/ }).first()).toBeVisible();
      if (wide) await expect(page.getByRole('table', { name: 'Daftar toko' })).toBeVisible();
      else await expect(page.getByRole('table')).toHaveCount(0);
      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-toko-${size.width}.png`, fullPage: true });

      await page.getByLabel('Cari toko').fill('sri');
      await expect(page.getByRole('button', { name: /Buah Segar/ }).first()).toBeHidden();
      expect(seen.some((s) => s.includes('q=sri'))).toBe(true);

      await page.getByRole('button', { name: /Sayur Bu Sri/ }).first().click();
      await page.getByRole('dialog').getByRole('link', { name: 'Buka penuh' }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Sayur Bu Sri' })).toBeVisible();
      await expect(page.getByText('Produk', { exact: true }).locator('..')).toContainText('14');
      await expect(page.getByText('0813*****001')).toBeVisible();
      await expect(page.getByText('Data keuangan toko tidak ditampilkan')).toBeVisible();
      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-toko-detail-${size.width}.png`, fullPage: true });
    });

    test('lists users and shows the stores of one', async ({ page }) => {
      await mockApi(page, routes);
      await page.goto('/admin/pengguna');
      await expect(page.getByRole('button', { name: /Sri Wahyuni/ }).first()).toBeVisible();
      await layout(page, size.width);
      await page.getByRole('button', { name: /Sri Wahyuni/ }).first().click();
      await page.getByRole('dialog').getByRole('link', { name: 'Buka penuh' }).click();
      await expect(page.getByRole('link', { name: /Sayur Bu Sri/ })).toBeVisible();
      await expect(page.getByText('Pemilik', { exact: true })).toBeVisible();
      await layout(page, size.width);
    });
  });
}

test.describe('lists in other states', () => {
  const base = {
    'GET /v1/me': routes['GET /v1/me'],
    'GET /v1/admin/totp': routes['GET /v1/admin/totp'],
  };

  test('pages with "Muat lagi", and a filter starts the list over', async ({ page }) => {
    const calls: string[] = [];
    await mockApi(page, {
      ...base,
      'GET /v1/admin/stores': ((_r, url) => {
        calls.push(url.search);
        if (url.searchParams.get('cursor')) return ok(apiSchema.adminStoreList, { items: [stores[1]!], nextCursor: null });
        if (url.searchParams.get('status') === 'nonaktif') return ok(apiSchema.adminStoreList, { items: [stores[1]!], nextCursor: null });
        return ok(apiSchema.adminStoreList, { items: [stores[0]!], nextCursor: stores[0]!.id });
      }) as Responder,
    });
    await page.goto('/admin/toko');
    await expect(page.getByRole('button', { name: /Sayur Bu Sri/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Buah Segar/ })).toBeHidden();
    await page.getByRole('button', { name: 'Muat lagi dari server' }).click();
    await expect(page.getByRole('button', { name: /Buah Segar/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Sayur Bu Sri/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Muat lagi dari server' })).toBeHidden();

    await page.getByLabel('Status toko').selectOption('nonaktif');
    await expect(page.getByRole('button', { name: /Sayur Bu Sri/ })).toBeHidden();
    await expect(page.getByRole('button', { name: /Buah Segar/ })).toBeVisible();
    const last = calls.at(-1)!;
    expect(last).toContain('status=nonaktif');
    expect(last).not.toContain('cursor=');

    await page.getByLabel('Paket toko').selectOption('juragan');
    await expect.poll(() => calls.at(-1)).toContain('plan=juragan');
  });

  test('says so when nothing matches, in both lists', async ({ page }) => {
    await mockApi(page, {
      ...base,
      'GET /v1/admin/stores': (() => ok(apiSchema.adminStoreList, { items: [], nextCursor: null })) as Responder,
      'GET /v1/admin/users': (() => ok(apiSchema.adminUserList, { items: [], nextCursor: null })) as Responder,
    });
    await page.goto('/admin/toko');
    await expect(page.getByText('Tidak ada toko yang cocok.')).toBeVisible();
    await page.goto('/admin/pengguna');
    await expect(page.getByText('Tidak ada pengguna yang cocok.')).toBeVisible();
  });

  test('shows an empty state for a user without stores', async ({ page }) => {
    await mockApi(page, {
      ...base,
      [`GET /v1/admin/users/${user.id}`]: (() => ok(apiSchema.adminUser, {
        id: user.id, name: user.name, phone: user.phone, isPlatformAdmin: false, createdAt: user.createdAt, memberships: [],
      })) as Responder,
    });
    await page.goto(`/admin/pengguna/${user.id}`);
    await expect(page.getByText('Belum terhubung ke toko mana pun.')).toBeVisible();
  });

  test('offers a retry after an error', async ({ page }) => {
    let calls = 0;
    await mockApi(page, {
      ...base,
      'GET /v1/admin/stores': (() => (++calls === 1
        ? refused(500, 'kesalahan_server', 'Terjadi kesalahan.')
        : ok(apiSchema.adminStoreList, { items: stores, nextCursor: null }))) as Responder,
    });
    await page.goto('/admin/toko');
    await page.getByRole('button', { name: 'Coba lagi' }).click();
    await expect(page.getByRole('button', { name: /Sayur Bu Sri/ })).toBeVisible();
  });

  test('asks to sign in again when the session has ended, and returns to the same detail', async ({ page }) => {
    await mockApi(page, {
      ...base,
      [`GET /v1/admin/stores/${stores[0]!.id}`]: (() => refused(401, 'perlu_masuk', 'Silakan masuk dulu.')) as Responder,
    });
    await page.goto(`/admin/toko/${stores[0]!.id}`);
    await expect(page.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', `/admin/masuk?next=/admin/toko/${stores[0]!.id}`);
  });
});

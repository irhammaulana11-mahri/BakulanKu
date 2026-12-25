/** "Perangkat yang masuk" on the owner's profile: see where the account is signed in and end one device at a time. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, fail, id, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, STORE_ID, storePath, type Routes } from './support/merchant';

const PROFILE = apiSchema.storeProfile.parse({
  id: STORE_ID, slug: 'sayur-bu-sri', name: 'Lapak Bu Sri', marketId: null, marketName: null, marketCity: null, stall: null,
  goodsCategory: 'sayur_buah', latitude: null, longitude: null, phone: '6281234567890', status: 'aktif',
  deactivatedBy: null, deactivationReason: null, delivery: { enabled: false, radiusKm: null, fee: 0 },
});
const HERE = { id: id(701), label: 'Chrome di Android', createdAt: '2026-12-24T01:00:00.000Z', lastActiveAt: '2026-12-25T02:00:00.000Z', current: true };
const THERE = { id: id(702), label: 'Firefox di Windows', createdAt: '2026-12-20T01:00:00.000Z', lastActiveAt: '2026-12-23T02:00:00.000Z', current: false };
const LIST = 'GET /v1/auth/sessions';
const END = (sessionId: string) => `DELETE /v1/auth/sessions/${sessionId}`;

function routes(overrides: Routes = {}): Routes {
  return merchantRoutes({
    'GET /v1/markets': () => apiSchema.marketList.parse({ items: [] }),
    [`GET ${storePath('/profile')}`]: () => ({ body: PROFILE }), // wrapped: it has a `status` field, which the mock would take for an HTTP status
    [LIST]: () => apiSchema.signedInDeviceList.parse({ items: [HERE, THERE] }),
    ...overrides,
  });
}
const section = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Perangkat yang masuk' });

test('the owner sees this device and the others, and the screen fits 360px', async ({ page }) => {
  await mockApi(page, routes());
  await page.goto('/pedagang/profil');
  await expect(page.getByRole('heading', { name: 'Perangkat yang masuk' })).toBeVisible();
  const items = section(page).getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('Perangkat ini');
  await expect(items.nth(0)).toContainText('Chrome di Android');
  await expect(items.nth(1)).toContainText('Firefox di Windows');
  await expect(items.nth(1)).toContainText('Terakhir aktif');
  await expect(items.nth(1)).not.toContainText('Perangkat ini');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/perangkat-masuk-360.png`, fullPage: true });
});

test('ending another device asks first, sends one request, and refreshes the list', async ({ page }) => {
  let ended = false;
  const calls = await mockApi(page, routes({
    [LIST]: () => apiSchema.signedInDeviceList.parse({ items: ended ? [HERE] : [HERE, THERE] }),
    [END(THERE.id)]: () => { ended = true; return { status: 204 }; },
  }));
  await page.goto('/pedagang/profil');
  await section(page).getByRole('button', { name: 'Akhiri Firefox di Windows' }).click();
  await expect(section(page).getByText(/Firefox di Windows akan keluar/)).toBeVisible();
  expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
  await section(page).getByRole('button', { name: 'Batal' }).click();
  await expect(section(page).getByText(/akan keluar/)).toHaveCount(0);
  await section(page).getByRole('button', { name: 'Akhiri Firefox di Windows' }).click();
  await section(page).getByRole('button', { name: 'Ya, akhiri' }).click();
  await expect(section(page).getByRole('listitem')).toHaveCount(1);
  await expect(section(page).getByText('Firefox di Windows')).toHaveCount(0);
  expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([END(THERE.id)]);
});

test('ending this device signs out and goes to the sign-in page', async ({ page }) => {
  const calls = await mockApi(page, routes({ [END(HERE.id)]: () => ({ status: 204 }) }));
  await page.goto('/pedagang/profil');
  await section(page).getByRole('button', { name: 'Keluar dari perangkat ini' }).click();
  await section(page).getByRole('button', { name: 'Ya, keluar' }).click();
  await expect(page).toHaveURL(/\/masuk/);
  expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([END(HERE.id)]);
});

test('a refusal says why and keeps the list; a failed load can be tried again', async ({ page }) => {
  let failing = true;
  await mockApi(page, routes({
    [LIST]: () => (failing ? fail(500, 'galat_server', 'Terjadi masalah di server.') : apiSchema.signedInDeviceList.parse({ items: [HERE, THERE] })),
    [END(THERE.id)]: () => fail(404, 'tidak_ditemukan', 'Perangkat itu tidak ditemukan.'),
  }));
  await page.goto('/pedagang/profil');
  await expect(section(page).getByRole('alert')).toBeVisible();
  failing = false;
  await section(page).getByRole('button', { name: 'Coba lagi' }).click();
  await expect(section(page).getByRole('listitem')).toHaveCount(2);
  await section(page).getByRole('button', { name: 'Akhiri Firefox di Windows' }).click();
  await section(page).getByRole('button', { name: 'Ya, akhiri' }).click();
  await expect(section(page).getByText('Perangkat itu tidak ditemukan.')).toBeVisible();
  await expect(section(page).getByRole('listitem')).toHaveCount(2);
});

test('an employee does not get this section, and the list is never asked for', async ({ page }) => {
  const calls = await mockApi(page, routes({ 'GET /v1/me': () => staff(['pesanan.lihat']) }));
  await page.goto('/pedagang/profil');
  await expect(page.getByRole('heading', { name: 'Profil Saya' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: 'Perangkat yang masuk' })).toHaveCount(0);
  expect(calls.filter((c) => c.path === LIST)).toHaveLength(0);
});

test('an empty list and a slow load each say so', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await mockApi(page, routes({ [LIST]: async () => { await gate; return apiSchema.signedInDeviceList.parse({ items: [] }); } }));
  await page.goto('/pedagang/profil');
  await expect(section(page).getByText('Memuat perangkat…')).toBeVisible();
  release();
  await expect(section(page).getByText('Belum ada perangkat')).toBeVisible();
});

test('when the list cannot be refreshed after ending a device, the screen says the list may be out of date', async ({ page }) => {
  let ended = false;
  await mockApi(page, routes({
    [LIST]: () => (ended ? fail(500, 'galat_server', 'Terjadi masalah di server.') : apiSchema.signedInDeviceList.parse({ items: [HERE, THERE] })),
    [END(THERE.id)]: () => { ended = true; return { status: 204 }; },
  }));
  await page.goto('/pedagang/profil');
  await section(page).getByRole('button', { name: 'Akhiri Firefox di Windows' }).click();
  await section(page).getByRole('button', { name: 'Ya, akhiri' }).click();
  await expect(section(page).getByText(/belum bisa diperbarui/)).toBeVisible();
  await section(page).getByRole('button', { name: 'Muat ulang' }).click();
  await expect(section(page).getByText(/belum bisa diperbarui/)).toBeVisible();
});

test('a rate limit on ending a device says so and does not ask for the list again', async ({ page }) => {
  const calls = await mockApi(page, routes({ [END(THERE.id)]: () => fail(429, 'terlalu_sering', 'Terlalu sering mencoba. Coba lagi sebentar.') }));
  await page.goto('/pedagang/profil');
  await expect(section(page).getByRole('listitem')).toHaveCount(2);
  const before = calls.filter((c) => c.path === LIST).length;
  await section(page).getByRole('button', { name: 'Akhiri Firefox di Windows' }).click();
  await section(page).getByRole('button', { name: 'Ya, akhiri' }).click();
  await expect(section(page).getByText('Terlalu sering mencoba. Coba lagi sebentar.')).toBeVisible();
  await expect(section(page).getByRole('listitem')).toHaveCount(2);
  expect(calls.filter((c) => c.path === LIST)).toHaveLength(before);
});

test('when the session is already gone, ending a device clears the sign-in hint and goes to the sign-in page', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('bk_masuk', '1'));
  await mockApi(page, routes({ [END(THERE.id)]: () => fail(401, 'perlu_masuk', 'Silakan masuk dulu.') }));
  await page.goto('/pedagang/profil');
  await section(page).getByRole('button', { name: 'Akhiri Firefox di Windows' }).click();
  await section(page).getByRole('button', { name: 'Ya, akhiri' }).click();
  await expect(page).toHaveURL(/\/masuk/);
  expect(await page.evaluate(() => window.localStorage.getItem('bk_masuk'))).toBeNull();
});


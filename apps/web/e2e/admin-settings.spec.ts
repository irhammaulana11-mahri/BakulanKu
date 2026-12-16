/** T31: the admin's settings menu. */
import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkScreen } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const user = (isPlatformAdmin: boolean): Responder => () => ok(apiSchema.meResponse, {
  user: { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin }, stores: [],
});
const PRICES = apiSchema.planPriceList.parse({ items: [
  { plan: 'pedagang', cycle: 'bulanan', amount: 29000, updatedAt: null }, { plan: 'pedagang', cycle: 'tahunan', amount: null, updatedAt: null },
  { plan: 'juragan', cycle: 'bulanan', amount: 59000, updatedAt: null }, { plan: 'juragan', cycle: 'tahunan', amount: null, updatedAt: null },
] });
const PLATFORM_ACCOUNT = apiSchema.platformBankAccount.parse({ configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null });
const settings = (supportPhone: string | null) =>
  ok(apiSchema.platformSettings, { supportPhone, appName: null, description: null, picEmail: null, updatedAt: '2026-12-07T05:00:00.000Z' });
const routes = (save: Responder = (request) => settings(request.postDataJSON().supportPhone)) => ({
  'GET /v1/me': user(true),
  'GET /v1/admin/totp': () => ok(apiSchema.totpState, { verified: true }),
  'GET /v1/admin/merchant-registrations': () => ok(apiSchema.adminRegistrationList, { items: [], nextCursor: null }),
  'GET /v1/admin/settings': () => settings('+6281234567890'),
  'PUT /v1/admin/settings': save,
  'GET /v1/admin/platform/prices': (() => ok(apiSchema.planPriceList, PRICES)) as Responder,
  'GET /v1/admin/platform/bank-account': (() => ok(apiSchema.platformBankAccount, PLATFORM_ACCOUNT)) as Responder,
});
const FIELD = 'Nomor WhatsApp PIC';
const NONE = { appName: null, description: null, picEmail: null };

test('opens from the admin menu and saves a number in +62 form', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Buka menu admin' }).click();
  await page.getByRole('button', { name: 'Sistem' }).click();
  await page.getByRole('link', { name: 'Pengaturan', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pengaturan Platform' })).toBeVisible();
  await page.getByRole('button', { name: 'Buka menu admin' }).click();
  await expect(page.getByRole('link', { name: 'Pengaturan', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Tutup menu' }).click();
  await expect(page.getByLabel(FIELD)).toHaveValue('+6281234567890');
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/admin-pengaturan-360.png`, fullPage: true });

  await page.getByLabel(FIELD).fill('0813-1111 2222');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Profil & footer tersimpan.')).toBeVisible();
  await expect(page.getByLabel(FIELD)).toHaveValue('+6281311112222');
  expect(calls.at(-1)?.body).toEqual({ supportPhone: '+6281311112222', ...NONE });
});

test('removes the number when the field is emptied', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/admin/pengaturan');
  await page.getByLabel(FIELD).fill('');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Profil & footer tersimpan.')).toBeVisible();
  expect(calls.at(-1)?.body).toEqual({ supportPhone: null, ...NONE });
});

test('explains a wrong number without sending it', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/admin/pengaturan');
  await page.getByLabel(FIELD).fill('021 555 1234');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Nomor WhatsApp tidak valid')).toBeVisible();
  expect(calls.filter((call) => call.key.startsWith('PUT'))).toHaveLength(0);
});

test('asks to sign in again when the session ended while saving', async ({ page }) => {
  await mockApi(page, routes(() => refused(401, 'belum_masuk', 'Silakan masuk dulu.')));
  await page.goto('/admin/pengaturan');
  await page.getByLabel(FIELD).fill('081311112222');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/admin/masuk?next=/admin/pengaturan');
});

test('shows nothing to someone who is not an admin', async ({ page }) => {
  await mockApi(page, { ...routes(), 'GET /v1/me': user(false) });
  await page.goto('/admin/pengaturan');
  await expect(page.getByText('Halaman ini khusus admin')).toBeVisible();
  await expect(page.getByLabel(FIELD)).toHaveCount(0);
});

test('saves the app name, the description and the PIC e-mail with the number, and shows what the server kept', async ({ page }) => {
  const calls = await mockApi(page, routes((request) => ok(apiSchema.platformSettings, { ...request.postDataJSON(), updatedAt: '2026-12-07T06:00:00.000Z' })));
  await page.goto('/admin/pengaturan');
  await page.getByLabel('Nama aplikasi').fill('  BakulanKu  ');
  await page.getByLabel('Deskripsi singkat').fill('Digitalisasi lapak pasar untuk UMKM.');
  await page.getByLabel('Email PIC').fill('Pic@Contoh.id');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Profil & footer tersimpan.')).toBeVisible();
  expect(calls.at(-1)?.body).toEqual({
    supportPhone: '+6281234567890', appName: 'BakulanKu', description: 'Digitalisasi lapak pasar untuk UMKM.', picEmail: 'pic@contoh.id',
  });
  await expect(page.getByLabel('Nama aplikasi')).toHaveValue('BakulanKu');
  await expect(page.getByLabel('Email PIC')).toHaveValue('pic@contoh.id');
});

test('explains a wrong e-mail, a one-letter name and a too short description without sending them', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/admin/pengaturan');
  await page.getByLabel('Nama aplikasi').fill('B');
  await page.getByLabel('Deskripsi singkat').fill('pendek');
  await page.getByLabel('Email PIC').fill('bukan-email');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Nama aplikasi 2 sampai 60 huruf')).toBeVisible();
  await expect(page.getByText('Deskripsi 10 sampai 200 huruf')).toBeVisible();
  await expect(page.getByText('Alamat email tidak valid')).toBeVisible();
  expect(calls.filter((call) => call.key.startsWith('PUT'))).toHaveLength(0);
});

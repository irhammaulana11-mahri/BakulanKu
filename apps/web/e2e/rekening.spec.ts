/** W-07d stage 3a: the store's bank account on "Lainnya": masked, typed again to change, and a WhatsApp code before it goes through. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import {
  checkA11y, fail, me, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath, type Routes,
} from './support/merchant';

const EMPTY = apiSchema.bankAccount.parse({ configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null });
const BRI = apiSchema.bankAccount.parse({
  configured: true, bankName: 'BRI', accountNumberMasked: '••••7890', accountHolder: 'Sri Wahyuni', updatedAt: '2026-12-07T05:00:00.000Z',
});
const SETTINGS = apiSchema.storeSettings.parse({ acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: null });
const NEEDS_CODE = () => fail(403, 'reauth_required', 'Konfirmasi dulu dengan kode WhatsApp yang kami kirim ke nomor Anda.');
const OTP = { resendAfterSeconds: 45, expiresInSeconds: 300 };

function routes(overrides: Routes = {}): Routes {
  return merchantRoutes({
    [`GET ${storePath('/settings')}`]: () => SETTINGS,
    [`GET ${storePath('/orders')}`]: () => ({ items: [], nextCursor: null }),
    ...overrides,
  });
}
const puts = (calls: Awaited<ReturnType<typeof mockApi>>) => calls.filter((c) => c.method === 'PUT' && c.path.endsWith('/bank-account'));
const section = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Rekening toko' });
const drawer = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: /rekening toko/i });
async function openPaymentTab(page: import('@playwright/test').Page) {
  await page.goto('/pedagang/lainnya');
  await page.getByRole('tab', { name: 'Pembayaran' }).click();
}

test('a store without an account fills it in, the number is cleaned, and only the last four digits are shown after', async ({ page }) => {
  let saved = false;
  const calls = await mockApi(page, routes({
    [`GET ${storePath('/bank-account')}`]: () => (saved ? BRI : EMPTY),
    [`PUT ${storePath('/bank-account')}`]: () => { saved = true; return BRI; },
  }));
  await openPaymentTab(page);
  await expect(section(page).getByText('Belum ada rekening yang tersimpan untuk lapak ini.')).toBeVisible();
  await expect(section(page).getByText('belum ditampilkan ke pembeli')).toBeVisible();

  await section(page).getByRole('button', { name: 'Tambah rekening' }).click();
  await expect(drawer(page)).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/rekening-360.png`, fullPage: true });

  await drawer(page).getByLabel('Bank').selectOption('BRI');
  await drawer(page).getByLabel('Nomor rekening').fill('1234 5678-90');
  await drawer(page).getByLabel('Nama pemilik rekening').fill('  Sri Wahyuni ');
  await drawer(page).getByRole('button', { name: 'Simpan rekening' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Perangkat lain keluar otomatis' })).toBeVisible();
  await expect(section(page).getByText('••••7890')).toBeVisible();
  await expect(section(page).getByRole('definition').filter({ hasText: 'BRI' })).toBeVisible();
  expect(puts(calls).map((c) => c.body)).toEqual([{ bankName: 'BRI', accountNumber: '1234567890', accountHolder: 'Sri Wahyuni' }]);
  await expect(page.getByText('1234567890')).toHaveCount(0);
});

test('changing an account starts without the old number, which has to be typed again', async ({ page }) => {
  await mockApi(page, routes({ [`GET ${storePath('/bank-account')}`]: () => BRI }));
  await openPaymentTab(page);
  await expect(section(page).getByText('••••7890')).toBeVisible();
  await section(page).getByRole('button', { name: 'Ubah' }).click();
  await expect(drawer(page).getByLabel('Nomor rekening')).toHaveValue('');
  await expect(drawer(page).getByLabel('Nama pemilik rekening')).toHaveValue('Sri Wahyuni');
  await expect(drawer(page).getByLabel('Bank')).toHaveValue('BRI');
});

test('does not send an account with a short number or no holder, and says what is wrong', async ({ page }) => {
  const calls = await mockApi(page, routes({ [`GET ${storePath('/bank-account')}`]: () => EMPTY }));
  await openPaymentTab(page);
  await section(page).getByRole('button', { name: 'Tambah rekening' }).click();
  await drawer(page).getByRole('button', { name: 'Simpan rekening' }).click();
  await expect(drawer(page).getByRole('alert').filter({ hasText: 'Pilih bank' })).toBeVisible();
  await drawer(page).getByLabel('Bank').selectOption('BCA');
  await drawer(page).getByLabel('Nomor rekening').fill('123');
  await drawer(page).getByRole('button', { name: 'Simpan rekening' }).click();
  await expect(drawer(page).getByRole('alert').filter({ hasText: 'Nomor rekening 6 sampai 20 angka' })).toBeVisible();
  await drawer(page).getByLabel('Nomor rekening').fill('1234567890');
  await drawer(page).getByRole('button', { name: 'Simpan rekening' }).click();
  await expect(drawer(page).getByRole('alert').filter({ hasText: 'Isi nama pemilik rekening' })).toBeVisible();
  expect(puts(calls)).toHaveLength(0);
});

test('a change asks for the WhatsApp code, then goes through on its own, once', async ({ page }) => {
  let confirmed = false;
  let codeRequests = 0;
  const calls = await mockApi(page, routes({
    [`GET ${storePath('/bank-account')}`]: () => BRI,
    'POST /v1/auth/reauth/request': () => { codeRequests += 1; return OTP; },
    'POST /v1/auth/reauth/verify': () => { confirmed = true; return { reauthUntil: '2026-12-07T05:05:00.000Z' }; },
    [`PUT ${storePath('/bank-account')}`]: () => (confirmed ? BRI : NEEDS_CODE()),
  }));
  await openPaymentTab(page);
  await section(page).getByRole('button', { name: 'Ubah' }).click();
  await drawer(page).getByLabel('Nomor rekening').fill('9876543210');
  await drawer(page).getByRole('button', { name: 'Simpan rekening' }).click();

  const confirm = page.locator('dialog[open]', { hasText: 'Verifikasi Keamanan' });
  await expect(confirm.getByLabel('Kode 6 angka')).toBeVisible();
  await confirm.getByLabel('Kode 6 angka').fill('123456');
  await confirm.getByRole('button', { name: 'Konfirmasi' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Rekening disimpan' })).toBeVisible();
  expect(codeRequests).toBe(1);
  // The same request goes out again once the code is accepted.
  expect(puts(calls)).toHaveLength(2);
  expect(puts(calls)[1]!.body).toEqual(puts(calls)[0]!.body);
});

test('closing the confirmation leaves the account as it was, and says so', async ({ page }) => {
  const calls = await mockApi(page, routes({
    [`GET ${storePath('/bank-account')}`]: () => BRI,
    'POST /v1/auth/reauth/request': () => OTP,
    [`PUT ${storePath('/bank-account')}`]: () => NEEDS_CODE(),
  }));
  await openPaymentTab(page);
  await section(page).getByRole('button', { name: 'Ubah' }).click();
  await drawer(page).getByLabel('Nomor rekening').fill('9876543210');
  await drawer(page).getByRole('button', { name: 'Simpan rekening' }).click();
  const confirm = page.locator('dialog[open]', { hasText: 'Verifikasi Keamanan' });
  await confirm.getByRole('button', { name: /Batal|Tutup/ }).first().click();
  await expect(drawer(page).getByRole('alert').filter({ hasText: 'Konfirmasi dulu' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Rekening disimpan' })).toHaveCount(0);
  expect(puts(calls)).toHaveLength(1);
});

test('shows the account but no way to change it to someone without the change permission', async ({ page }) => {
  await mockApi(page, routes({
    'GET /v1/me': () => me({ permissions: ['pesanan.lihat', 'produk.lihat', 'toko.pengaturan'] }),
    [`GET ${storePath('/bank-account')}`]: () => BRI,
  }));
  await openPaymentTab(page);
  await expect(section(page).getByText('••••7890')).toBeVisible();
  await expect(section(page).getByRole('button', { name: 'Ubah' })).toHaveCount(0);
});

test('staff do not see the account at all, and the app does not ask for it', async ({ page }) => {
  const calls = await mockApi(page, routes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'produk.lihat']) }));
  await page.goto('/pedagang/lainnya');
  await expect(page.getByRole('link', { name: 'Bagikan ke WhatsApp' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Rekening toko' })).toHaveCount(0);
  expect(calls.some((c) => c.path.endsWith('/bank-account'))).toBe(false);
});

test('a failed load can be tried again', async ({ page }) => {
  let tries = 0;
  await mockApi(page, routes({
    [`GET ${storePath('/bank-account')}`]: () => { tries += 1; return tries === 1 ? fail(500, 'galat', 'Terjadi masalah. Coba lagi.') : BRI; },
  }));
  await openPaymentTab(page);
  await section(page).getByRole('button', { name: /Coba lagi/ }).click();
  await expect(section(page).getByText('••••7890')).toBeVisible();
});

test('a failed save says so and keeps what was typed, and Batal leaves the account as it was', async ({ page }) => {
  let fails = true;
  const calls = await mockApi(page, routes({
    [`GET ${storePath('/bank-account')}`]: () => BRI,
    [`PUT ${storePath('/bank-account')}`]: () => (fails ? fail(500, 'galat', 'Terjadi masalah. Coba lagi.') : BRI),
  }));
  await openPaymentTab(page);
  await section(page).getByRole('button', { name: 'Ubah' }).click();
  await expect(drawer(page).getByLabel('Bank')).toBeVisible();
  await drawer(page).getByLabel('Nomor rekening').fill('9876543210');
  await drawer(page).getByRole('button', { name: 'Simpan rekening' }).click();
  await expect(drawer(page).getByRole('alert').filter({ hasText: 'Terjadi masalah' })).toBeVisible();
  await expect(drawer(page).getByLabel('Nomor rekening')).toHaveValue('9876543210');
  fails = false;
  await drawer(page).getByRole('button', { name: 'Batal' }).click();
  await expect(section(page).getByText('••••7890')).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(puts(calls)).toHaveLength(1);
});

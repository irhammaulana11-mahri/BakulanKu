import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkScreen } from './checks';
import { OTP_SENT, mockApi, ok, refused, uuid } from './mock-api';

// A service worker would answer before page.route sees the request.
test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };

async function askForCode(page: Page) {
  await page.goto('/masuk');
  await page.getByLabel('Nomor WhatsApp').fill('0812 0000 0001');
  await page.getByRole('button', { name: 'Kirim kode' }).click();
}

test('signs in with a phone number and a code, then opens the admin page', async ({ page }) => {
  let tries = 0;
  let signedIn = false;
  const calls = await mockApi(page, {
    'POST /v1/auth/otp/request': () => ok(apiSchema.otpSent, OTP_SENT),
    'POST /v1/auth/otp/verify': () => {
      if (++tries === 1) return refused(400, 'kode_salah', 'Kode salah. Masih bisa coba 4 kali lagi.');
      signedIn = true;
      return ok(apiSchema.sessionResponse, { user: admin });
    },
    // Before the code is accepted nobody is signed in, so the sign-in page stays (a signed-in person would be sent on).
    'GET /v1/me': () => (signedIn ? ok(apiSchema.meResponse, { user: admin, stores: [] }) : refused(401, 'perlu_masuk', 'Silakan masuk.')),
    'GET /v1/admin/merchant-registrations': () => ok(apiSchema.adminRegistrationList, { items: [], nextCursor: null }),
  });
  await page.goto('/masuk');
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/masuk-360.png`, fullPage: true });

  await askForCode(page);
  await expect(page.getByLabel('Kode 6 angka')).toBeFocused();
  await expect(page.getByRole('button', { name: /Kirim ulang kode \(\d+ detik\)/ })).toBeDisabled();
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/masuk-kode-360.png`, fullPage: true });

  await page.getByLabel('Kode 6 angka').fill('111111');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Kode salah' })).toBeVisible();

  await page.getByLabel('Kode 6 angka').fill('222222');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);

  expect(calls.find((c) => c.key === 'POST /v1/auth/otp/request')?.body).toEqual({ phone: '0812 0000 0001' });
  // Nothing personal is left behind in the browser.
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toMatch(/8120000|222222/);
  expect(page.url()).not.toMatch(/8120000|222222/);
});

test('rejects a wrong number without calling the API', async ({ page }) => {
  const calls = await mockApi(page, {});
  await page.goto('/masuk');
  await page.getByLabel('Nomor WhatsApp').fill('12345');
  await page.getByRole('button', { name: 'Kirim kode' }).click();
  await expect(page.getByText('Nomor WhatsApp tidak valid')).toBeVisible();
  // The footer may read the support number and the page asks who is signed in; the sign-in itself must not call the API.
  expect(calls.filter((c) => c.key !== 'GET /v1/support-contact' && c.key !== 'GET /v1/me')).toEqual([]);
});

test('shows the wait message of the API when a code was asked too soon', async ({ page }) => {
  await mockApi(page, {
    'POST /v1/auth/otp/request': () => refused(429, 'terlalu_sering', 'Tunggu 30 detik sebelum minta kode lagi.', { 'retry-after': '30' }),
  });
  await askForCode(page);
  await expect(page.getByText('Tunggu 30 detik sebelum minta kode lagi.')).toBeVisible();
  await expect(page.getByLabel('Nomor WhatsApp')).toBeVisible();
});

test('the code can be sent again once the wait is over', async ({ page }) => {
  const calls = await mockApi(page, {
    'POST /v1/auth/otp/request': () => ok(apiSchema.otpSent, { resendAfterSeconds: 1, expiresInSeconds: 300 }),
  });
  await askForCode(page);
  await page.getByRole('button', { name: 'Kirim ulang kode', exact: true }).click();
  await expect(page.getByText('Kode baru sudah dikirim.')).toBeVisible();
  expect(calls.filter((c) => c.key === 'POST /v1/auth/otp/request')).toHaveLength(2);

  await page.getByRole('button', { name: 'Ganti nomor' }).click();
  await expect(page.getByLabel('Nomor WhatsApp')).toHaveValue('0812 0000 0001');
});

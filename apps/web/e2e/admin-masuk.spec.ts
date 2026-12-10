import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { checkScreen } from './checks';
import { OTP_SENT, mockApi, ok, uuid } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const merchant = { ...admin, id: uuid(2), name: 'Pedagang', isPlatformAdmin: false };

async function signIn(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  await page.getByLabel('Nomor WhatsApp').fill('0812 0000 0001');
  await page.getByRole('button', { name: 'Kirim kode' }).click();
  await page.getByLabel('Kode 6 angka').fill('222222');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
}

test('the admin has a sign-in page of its own, with nothing for merchants or buyers on it', async ({ page }) => {
  await mockApi(page, {});
  await page.goto('/admin/masuk');
  await expect(page.getByRole('heading', { name: 'Masuk admin BakulanKu' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Daftar/ })).toHaveCount(0);
  await expect(page.getByText('Belum punya toko')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await checkScreen(page);
});

test('signs in and goes to the page that was asked for under /admin', async ({ page }) => {
  await mockApi(page, {
    'POST /v1/auth/otp/request': () => ok(apiSchema.otpSent, OTP_SENT),
    'POST /v1/auth/otp/verify': () => ok(apiSchema.sessionResponse, { user: admin }),
    'GET /v1/me': () => ok(apiSchema.meResponse, { user: admin, stores: [] }),
  });
  await signIn(page, '/admin/masuk?next=/admin/audit');
  await expect(page).toHaveURL(/\/admin\/audit$/);
});

test('never follows a link out of /admin, and a person who is not an admin meets the admin gate', async ({ page }) => {
  await mockApi(page, {
    'POST /v1/auth/otp/request': () => ok(apiSchema.otpSent, OTP_SENT),
    'POST /v1/auth/otp/verify': () => ok(apiSchema.sessionResponse, { user: merchant }),
    'GET /v1/me': () => ok(apiSchema.meResponse, { user: merchant, stores: [] }),
  });
  await signIn(page, '/admin/masuk?next=/pedagang/pesanan');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText('Halaman ini khusus admin')).toBeVisible();
});

test('the public sign-in page does not point to it', async ({ page }) => {
  await mockApi(page, {});
  await page.goto('/masuk');
  await expect(page.locator('a[href^="/admin"]')).toHaveCount(0);
});

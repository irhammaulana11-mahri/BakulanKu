import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkScreen } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const me: Responder = () => ok(apiSchema.meResponse, { user: admin, stores: [] });
const state = (verified: boolean) => ok(apiSchema.totpState, { verified });
const queue: Responder = () => ok(apiSchema.adminRegistrationList, { items: [], nextCursor: null });

test('asks the admin for the authenticator code before showing anything', async ({ page }) => {
  let verified = false;
  const calls = await mockApi(page, {
    'GET /v1/me': me,
    'GET /v1/admin/totp': () => state(verified),
    'GET /v1/admin/merchant-registrations': queue,
    'POST /v1/admin/totp/verify': (request) => {
      if (request.postDataJSON().code !== '123456') {
        return refused(400, 'kode_salah', 'Kode salah atau sudah dipakai. Tunggu kode berikutnya di aplikasi.');
      }
      verified = true;
      return { status: 204 };
    },
  });
  await page.goto('/admin/verifikasi');
  const field = page.getByLabel('Kode dari aplikasi authenticator');
  await expect(field).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Menu admin' })).toBeHidden();
  expect(calls.filter((c) => c.key.endsWith('merchant-registrations'))).toHaveLength(0);
  // The wrong number must not be a dead end.
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/admin-kode-360.png`, fullPage: true });

  await field.fill('000000');
  await page.getByRole('button', { name: 'Buka halaman admin' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Kode salah');

  await field.fill('123 456');
  await page.getByRole('button', { name: 'Buka halaman admin' }).click();
  await expect(page.getByText('Belum ada pendaftaran di sini.')).toBeVisible();
});

test('asks again when the twelve hours run out while the page is open', async ({ page }) => {
  let verified = true;
  await mockApi(page, {
    'GET /v1/me': me,
    'GET /v1/admin/totp': () => state(verified),
    'GET /v1/admin/merchant-registrations': () => (verified
      ? queue(undefined as never, undefined as never)
      : refused(403, 'perlu_totp', 'Masukkan kode dari aplikasi authenticator dulu.')),
  });
  await page.goto('/admin/verifikasi');
  await expect(page.getByText('Belum ada pendaftaran di sini.')).toBeVisible();
  verified = false;
  await page.getByRole('tab', { name: /Ditolak/ }).click();
  await expect(page.getByLabel('Kode dari aplikasi authenticator')).toBeVisible();
});

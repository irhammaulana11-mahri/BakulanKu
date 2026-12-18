import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { checkScreen } from './checks';
import { mockApi, ok, refused, uuid } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const merchant = { ...admin, id: uuid(2), name: 'Pedagang', isPlatformAdmin: false };

async function signIn(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  await page.getByLabel('Surel').fill('admin@contoh.id');
  await page.getByRole('textbox', { name: 'Kata sandi' }).fill('kuda-hijau-menyeberang-jalan');
  await page.getByLabel('Kode authenticator').fill('222222');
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
  let signedIn = false;
  await mockApi(page, {
    'POST /v1/admin/auth/login': () => { signedIn = true; return ok(apiSchema.sessionResponse, { user: admin }); },
    'GET /v1/me': () => (signedIn ? ok(apiSchema.meResponse, { user: admin, stores: [] }) : refused(401, 'perlu_masuk', 'Silakan masuk.')),
  });
  await signIn(page, '/admin/masuk?next=/admin/audit');
  await expect(page).toHaveURL(/\/admin\/audit$/);
});

test('has no phone number or WhatsApp code on it, and says nothing specific when the sign-in is refused', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, {
    'POST /v1/admin/auth/login': (request) => { sent = request.postDataJSON(); return refused(401, 'login_gagal', 'Surel, kata sandi, atau kode salah. Setelah 5 kali salah berturut-turut, akun terkunci 15 menit.'); },
  });
  await page.goto('/admin/masuk');
  await expect(page.getByLabel('Nomor WhatsApp')).toHaveCount(0);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByText('Isi surel, kata sandi, dan kode 6 angka')).toBeVisible();
  expect(sent).toBeUndefined();
  await page.getByLabel('Surel').fill('Admin@Contoh.id');
  await page.getByRole('textbox', { name: 'Kata sandi' }).fill('kuda-hijau-menyeberang-jalan');
  await page.getByLabel('Kode authenticator').fill('ab12');
  await expect(page.getByLabel('Kode authenticator')).toHaveValue('12');
  await page.getByLabel('Kode authenticator').fill('123456');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByText(/Surel, kata sandi, atau kode salah/)).toBeVisible();
  expect(sent).toEqual({ email: 'Admin@Contoh.id', password: 'kuda-hijau-menyeberang-jalan', code: '123456' });
  await expect(page.getByRole('textbox', { name: 'Kata sandi' })).toHaveValue('');
  await expect(page.getByLabel('Kode authenticator')).toHaveValue('');
});

test('never follows a link out of /admin, and a person who is not an admin meets the admin gate', async ({ page }) => {
  await mockApi(page, {
    'POST /v1/admin/auth/login': () => ok(apiSchema.sessionResponse, { user: merchant }),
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

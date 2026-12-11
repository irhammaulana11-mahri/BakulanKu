import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkScreen } from './checks';
import { OTP_SENT, mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const ID = uuid(7);
const R = '/v1/merchant-registrations';
const waiting = { status: 'menunggu_verifikasi', storeName: 'Sayur Bu Sri', rejectionReason: null };

const routes: Record<string, Responder> = {
  'GET /v1/markets': () => ok(apiSchema.marketList, { items: [{ id: uuid(1), name: 'Pasar Legi', city: 'Solo' }] }),
  [`POST ${R}`]: () => ok(apiSchema.registrationCreated, { registrationId: ID, ...OTP_SENT }, 201),
  [`POST ${R}/${ID}/verify`]: () => ok(apiSchema.registrationStatus, waiting),
  [`GET ${R}/${ID}`]: () => ok(apiSchema.registrationStatus, waiting),
};

async function fill(page: Page) {
  await page.getByLabel('Nama Anda').fill('Sri Wahyuni');
  await page.getByLabel('Nomor WhatsApp').fill('0812 3456 7890');
  await page.getByLabel('Nama toko').fill('Sayur Bu Sri');
  await page.getByLabel('Pasar').selectOption({ label: 'Pasar Legi (Solo)' });
  await page.getByLabel('Jenis dagangan').selectOption({ label: 'Sayur dan buah' });
}
const send = (page: Page) => page.getByRole('button', { name: 'Kirim kode ke WhatsApp' }).click();
const check = (page: Page) => page.getByRole('button', { name: 'Verifikasi' }).click();
const storage = (page: Page) => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));

test('signs a merchant up in three steps and keeps nothing personal in the browser', async ({ page }) => {
  const calls = await mockApi(page, routes);
  await page.goto('/daftar');
  await expect(page.getByText('Langkah 1 dari 3')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Pasar Legi (Solo)' })).toBeAttached();
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/daftar-360.png`, fullPage: true });

  await send(page);
  await expect(page.getByText('Pilih pasar tempat Anda berjualan.')).toBeVisible();
  await expect(page.getByLabel('Nama Anda')).toBeFocused();
  expect(calls.some((c) => c.key === `POST ${R}`)).toBe(false);
  await checkScreen(page);

  await fill(page);
  await send(page);
  await expect(page.getByText('Langkah 2 dari 3')).toBeVisible();
  expect(calls.find((c) => c.key === `POST ${R}`)?.body).toEqual({
    name: 'Sri Wahyuni', phone: '+6281234567890', storeName: 'Sayur Bu Sri', marketId: uuid(1), goodsCategory: 'sayur_buah',
  });
  expect(await storage(page)).not.toMatch(/81234|Sri/);
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/daftar-kode-360.png`, fullPage: true });

  await page.getByLabel('Kode 6 angka').fill('123456');
  await check(page);
  await expect(page.getByText('Langkah 3 dari 3')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Menunggu verifikasi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Menunggu verifikasi' }).locator('xpath=..')).toContainText(/1\s×\s24\sjam/);
  expect(await storage(page)).not.toMatch(/81234|123456/);
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/daftar-menunggu-360.png`, fullPage: true });
});

test('going back without changes returns to the code instead of asking for a new one', async ({ page }) => {
  const calls = await mockApi(page, routes);
  await page.goto('/daftar');
  await fill(page);
  await send(page);
  await page.getByRole('button', { name: 'Ubah data' }).click();
  await expect(page.getByLabel('Nama toko')).toHaveValue('Sayur Bu Sri');
  await send(page);
  await expect(page.getByLabel('Kode 6 angka')).toBeVisible();
  expect(calls.filter((c) => c.key === `POST ${R}`)).toHaveLength(1);
});

test('survives a reload while the person is reading the code in WhatsApp', async ({ page }) => {
  let status = 'menunggu_otp';
  await mockApi(page, {
    ...routes,
    [`GET ${R}/${ID}`]: () => ok(apiSchema.registrationStatus, { ...waiting, status }),
  });
  await page.goto('/daftar');
  await fill(page);
  await send(page);
  await expect(page.getByLabel('Kode 6 angka')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Kode 6 angka')).toBeVisible();

  status = 'ditolak';
  await page.unroute('**/api/**');
  await mockApi(page, {
    ...routes,
    [`GET ${R}/${ID}`]: () => ok(apiSchema.registrationStatus, { ...waiting, status, rejectionReason: 'Pasar tidak sesuai.' }),
  });
  await page.reload();
  await expect(page.getByText('Pasar tidak sesuai.')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Daftar lagi' }).click();
  await expect(page.getByLabel('Nama toko')).toBeVisible();
  expect(await storage(page)).not.toContain(ID);
});

test('explains when the number already has a registration being checked', async ({ page }) => {
  const message = 'Nomor ini sudah punya pendaftaran yang sedang diperiksa admin. Kabarnya kami kirim lewat WhatsApp paling lambat 1×24 jam.';
  await mockApi(page, { ...routes, [`POST ${R}/${ID}/verify`]: () => refused(409, 'pendaftaran_aktif', message) });
  await page.goto('/daftar');
  await fill(page);
  await send(page);
  await page.getByLabel('Kode 6 angka').fill('123456');
  await check(page);
  await expect(page.getByRole('heading', { name: 'Pendaftaran Anda sedang diperiksa' })).toBeVisible();
  await expect(page.getByText(message)).toBeVisible();
  await checkScreen(page);
  expect(await storage(page)).not.toContain(ID);
});

test('shows the API messages for a wrong code and a code asked too soon', async ({ page }) => {
  await mockApi(page, {
    ...routes,
    [`POST ${R}`]: () => refused(429, 'terlalu_sering', 'Tunggu 20 detik sebelum minta kode lagi.', { 'retry-after': '20' }),
  });
  await page.goto('/daftar');
  await fill(page);
  await send(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Tunggu 20 detik' })).toBeVisible();

  await page.unroute('**/api/**');
  await mockApi(page, {
    ...routes, [`POST ${R}/${ID}/verify`]: () => refused(400, 'kode_salah', 'Kode salah. Masih bisa coba 4 kali lagi.'),
  });
  await send(page);
  await page.getByLabel('Kode 6 angka').fill('000000');
  await check(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Kode salah' })).toBeVisible();
});

test('lets the visitor retry when the list of markets cannot be loaded', async ({ page }) => {
  let tries = 0;
  await mockApi(page, {
    'GET /v1/markets': (request, url) => (++tries === 1
      ? refused(503, 'server_bermasalah', 'Server sedang bermasalah. Coba lagi sebentar lagi.')
      : routes['GET /v1/markets']!(request, url)),
  });
  await page.goto('/daftar');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByRole('option', { name: 'Pasar Legi (Solo)' })).toBeAttached();
});

test('lets the visitor enter a market name and city manually when not listed', async ({ page }) => {
  const calls = await mockApi(page, routes);
  await page.goto('/daftar');
  await page.getByLabel('Nama Anda').fill('Sri Wahyuni');
  await page.getByLabel('Nomor WhatsApp').fill('0812 3456 7890');
  await page.getByLabel('Nama toko').fill('Sayur Bu Sri');
  await page.getByLabel('Pasar').selectOption({ label: 'Pasar belum terdaftar (isi manual)' });
  await expect(page.getByLabel('Nama pasar')).toBeVisible();
  await expect(page.getByLabel('Kota / kabupaten')).toBeVisible();
  await page.getByLabel('Jenis dagangan').selectOption({ label: 'Sayur dan buah' });

  await send(page);
  await expect(page.getByText('Isi nama pasar, minimal 2 huruf.')).toBeVisible();
  await expect(page.getByText('Isi nama kota atau kabupaten, minimal 2 huruf.')).toBeVisible();
  expect(calls.some((c) => c.key === `POST ${R}`)).toBe(false);

  await page.getByLabel('Nama pasar').fill('Pasar Wage');
  await page.getByLabel('Kota / kabupaten').fill('Banyumas');
  await checkScreen(page);
  await send(page);
  await expect(page.getByText('Langkah 2 dari 3')).toBeVisible();
  expect(calls.find((c) => c.key === `POST ${R}`)?.body).toEqual({
    name: 'Sri Wahyuni',
    phone: '+6281234567890',
    storeName: 'Sayur Bu Sri',
    customMarketName: 'Pasar Wage',
    customMarketCity: 'Banyumas',
    goodsCategory: 'sayur_buah',
  });
});

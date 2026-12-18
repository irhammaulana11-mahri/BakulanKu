import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkScreen } from './checks';
import { OTP_SENT, mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const ID = uuid(7);
const R = '/v1/merchant-registrations';
const waiting = { status: 'menunggu_verifikasi', storeName: 'Sayur Bu Sri', rejectionReason: null };
const TINY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');

const routes: Record<string, Responder> = {
  'GET /v1/markets': () => ok(apiSchema.marketList, { items: [{ id: uuid(1), name: 'Pasar Legi', city: 'Solo' }] }),
  [`POST ${R}`]: () => ok(apiSchema.registrationCreated, { registrationId: ID }, 201),
  [`POST ${R}/${ID}/photo`]: () => ({ status: 204 }),
  [`POST ${R}/${ID}/otp`]: () => ok(apiSchema.otpSent, OTP_SENT),
  [`POST ${R}/${ID}/verify`]: () => ok(apiSchema.registrationStatus, waiting),
  [`GET ${R}/${ID}`]: () => ok(apiSchema.registrationStatus, waiting),
};

/** The location is a searchable list: open it, type a few letters, tap the match. */
async function pickLocation(page: Page, typed: string, option: string) {
  await page.getByRole('button', { name: 'Lokasi', exact: true }).click();
  if (typed) await page.getByPlaceholder('Cari nama lokasi atau kota…').fill(typed);
  await page.getByRole('option', { name: option }).click();
}

async function fill(page: Page) {
  await page.getByLabel('Nama Anda').fill('Sri Wahyuni');
  await page.getByLabel('Nomor WhatsApp').fill('0812 3456 7890');
  await page.getByLabel('Nama toko').fill('Sayur Bu Sri');
  await pickLocation(page, 'legi', 'Pasar Legi (Solo)');
  await page.getByLabel('Patokan atau nomor lapak').fill('B-12');
  await page.getByLabel('Jenis dagangan').selectOption({ label: 'Sayur dan buah' });
}
const send = (page: Page) => page.getByRole('button', { name: 'Lanjut ke foto lapak' }).click();
async function uploadPhoto(page: Page) {
  await page.getByLabel('Foto lapak').setInputFiles({ name: 'lapak.png', mimeType: 'image/png', buffer: TINY_PNG });
  await expect(page.getByAltText('Pratinjau foto lapak')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ganti foto' })).toBeVisible();
  await page.getByRole('button', { name: 'Kirim foto & lanjut' }).click();
}
const check = (page: Page) => page.getByRole('button', { name: 'Verifikasi' }).click();
const storage = (page: Page) => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));

test('signs a merchant up in four steps with location and stall photo, keeping nothing personal in the browser', async ({ page, context }) => {
  test.slow(); // five axe scans and three full-page screenshots: past 30s on a loaded machine
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -7.5666, longitude: 110.8166 });
  const calls = await mockApi(page, routes);
  await page.goto('/daftar');
  await expect(page.getByText('Langkah 1 dari 4')).toBeVisible();
  await page.getByRole('button', { name: 'Lokasi', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Pasar Legi (Solo)' })).toBeVisible();
  await page.getByPlaceholder('Cari nama lokasi atau kota…').fill('solo');
  await expect(page.getByRole('option', { name: 'Pasar Legi (Solo)' })).toBeVisible();
  await page.getByPlaceholder('Cari nama lokasi atau kota…').fill('tidak-ada');
  await expect(page.getByRole('listbox', { name: 'Lokasi' }).getByRole('option')).toHaveCount(1); // only "not listed" stays
  await page.keyboard.press('Escape');
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/daftar-360.png`, fullPage: true });

  await send(page);
  await expect(page.getByText('Pilih lokasi tempat Anda berjualan.')).toBeVisible();
  await expect(page.getByLabel('Nama Anda')).toBeFocused();
  expect(calls.some((c) => c.key === `POST ${R}`)).toBe(false);
  await checkScreen(page);

  await fill(page);
  await expect(page.getByText('Titik ini tampil di peta "Cari lapak" supaya pembeli bisa menemukan lapak Anda. Boleh dikosongkan, dan bisa diubah nanti di Profil.')).toBeVisible();
  await page.getByRole('button', { name: 'Pakai lokasi saya sekarang' }).click();
  await expect(page.getByText('Lokasi tersimpan')).toBeVisible();
  await send(page);

  await expect(page.getByText('Langkah 2 dari 4')).toBeVisible();
  await expect(page.getByText('Foto lapak hanya dilihat tim BakulanKu untuk memastikan lapak Anda nyata. Tidak tampil di toko.')).toBeVisible();
  expect(calls.some((c) => c.key === `POST ${R}/${ID}/otp`)).toBe(false);
  expect(calls.find((c) => c.key === `POST ${R}`)?.body).toEqual({
    name: 'Sri Wahyuni',
    phone: '+6281234567890',
    storeName: 'Sayur Bu Sri',
    marketId: uuid(1),
    stall: 'B-12',
    goodsCategory: 'sayur_buah',
    location: { latitude: -7.5666, longitude: 110.8166 },
  });
  await checkScreen(page);

  await uploadPhoto(page);
  const photoBody = calls.find((c) => c.key === `POST ${R}/${ID}/photo`)?.body as { contentType: string; data: string } | undefined;
  expect(photoBody?.contentType).toBe('image/jpeg');
  expect(photoBody?.data.length).toBeGreaterThanOrEqual(100);
  const photoIndex = calls.findIndex((c) => c.key === `POST ${R}/${ID}/photo`);
  const otpIndex = calls.findIndex((c) => c.key === `POST ${R}/${ID}/otp`);
  expect(photoIndex).toBeGreaterThan(-1);
  expect(otpIndex).toBeGreaterThan(photoIndex);

  await expect(page.getByText('Langkah 3 dari 4')).toBeVisible();
  expect(await storage(page)).not.toMatch(/81234|Sri/);
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/daftar-kode-360.png`, fullPage: true });

  await page.getByLabel('Kode 6 angka').fill('123456');
  await check(page);
  await expect(page.getByText('Langkah 4 dari 4')).toBeVisible();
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
  await uploadPhoto(page);
  await page.getByRole('button', { name: 'Ubah data' }).click();
  await expect(page.getByLabel('Nama toko')).toHaveValue('Sayur Bu Sri');
  await send(page);
  await expect(page.getByLabel('Kode 6 angka')).toBeVisible();
  expect(calls.filter((c) => c.key === `POST ${R}`)).toHaveLength(1);
  expect(calls.filter((c) => c.key === `POST ${R}/${ID}/otp`)).toHaveLength(1);
});

test('returns to the photo step when verify answers 409 foto_belum_ada', async ({ page }) => {
  await mockApi(page, {
    ...routes,
    [`POST ${R}/${ID}/verify`]: () => refused(409, 'foto_belum_ada', 'Unggah foto lapak dulu sebelum verifikasi.'),
  });
  await page.goto('/daftar');
  await fill(page);
  await send(page);
  await uploadPhoto(page);
  await page.getByLabel('Kode 6 angka').fill('123456');
  await check(page);
  await expect(page.getByText('Langkah 2 dari 4')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Unggah foto lapak dulu' })).toBeVisible();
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
  await uploadPhoto(page);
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
  await uploadPhoto(page);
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
    [`POST ${R}/${ID}/otp`]: () => refused(429, 'terlalu_sering', 'Tunggu 20 detik sebelum minta kode lagi.', { 'retry-after': '20' }),
    [`POST ${R}/${ID}/verify`]: () => refused(400, 'kode_salah', 'Kode salah. Masih bisa coba 4 kali lagi.'),
  });
  await page.goto('/daftar');
  await fill(page);
  await send(page);
  await uploadPhoto(page);
  await expect(page.getByText('Langkah 3 dari 4')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Tunggu 20 detik' })).toBeVisible();

  await page.getByLabel('Kode 6 angka').fill('000000');
  await check(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Kode salah' })).toBeVisible();
});

test('stays on the photo step on otp failure and retries otp without re-uploading the photo', async ({ page }) => {
  let otpTries = 0;
  const calls = await mockApi(page, {
    ...routes,
    [`POST ${R}/${ID}/otp`]: () => (++otpTries === 1
      ? refused(503, 'server_bermasalah', 'Server sedang bermasalah. Coba lagi sebentar lagi.')
      : ok(apiSchema.otpSent, OTP_SENT)),
  });
  await page.goto('/daftar');
  await fill(page);
  await send(page);
  await uploadPhoto(page);
  await expect(page.getByText('Langkah 2 dari 4')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Server sedang bermasalah' })).toBeVisible();

  await page.getByRole('button', { name: 'Kirim foto & lanjut' }).click();
  await expect(page.getByText('Langkah 3 dari 4')).toBeVisible();
  expect(calls.filter((c) => c.key === `POST ${R}/${ID}/photo`)).toHaveLength(1);
  expect(calls.filter((c) => c.key === `POST ${R}/${ID}/otp`)).toHaveLength(2);
});

test('returns to the photo step when resend answers 409 foto_belum_ada', async ({ page }) => {
  await mockApi(page, {
    ...routes,
    [`GET ${R}/${ID}`]: () => ok(apiSchema.registrationStatus, { ...waiting, status: 'menunggu_otp' }),
    [`POST ${R}/${ID}/otp`]: () => refused(409, 'foto_belum_ada', 'Unggah foto lapak dulu sebelum minta kode.'),
  });
  await page.goto('/daftar');
  await page.evaluate((id) => sessionStorage.setItem('bakulanku:pendaftaran', id), ID);
  await page.reload();
  await expect(page.getByText('Langkah 3 dari 4')).toBeVisible();
  await page.getByRole('button', { name: 'Kirim ulang kode' }).click();
  await expect(page.getByText('Langkah 2 dari 4')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Unggah foto lapak dulu' })).toBeVisible();
});

test('lets the visitor retry when the list of markets cannot be loaded', async ({ page }) => {
  let tries = 0;
  await mockApi(page, {
    'GET /v1/markets': (request, url) => (++tries === 1
      ? refused(503, 'server_bermasalah', 'Server sedang bermasalah. Coba lagi sebentar lagi.')
      : routes['GET /v1/markets']!(request, url)),
  });
  await page.goto('/daftar');
  await expect(page.getByRole('button', { name: 'Lokasi', exact: true })).toContainText('Daftar lokasi belum termuat');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByRole('button', { name: 'Lokasi', exact: true })).toContainText('Pilih lokasi');
  await page.getByRole('button', { name: 'Lokasi', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Pasar Legi (Solo)' })).toBeVisible();
});

test('lets the visitor enter a market name and city manually when not listed', async ({ page }) => {
  const calls = await mockApi(page, routes);
  await page.goto('/daftar');
  await page.getByLabel('Nama Anda').fill('Sri Wahyuni');
  await page.getByLabel('Nomor WhatsApp').fill('0812 3456 7890');
  await page.getByLabel('Nama toko').fill('Sayur Bu Sri');
  await pickLocation(page, '', 'Lokasi belum terdaftar (isi manual)');
  await expect(page.getByLabel('Nama lokasi')).toBeVisible();
  await expect(page.getByLabel('Kota / kabupaten')).toBeVisible();
  await page.getByLabel('Patokan atau nomor lapak').fill('Los 7 blok C');
  await page.getByLabel('Jenis dagangan').selectOption({ label: 'Sayur dan buah' });

  await send(page);
  await expect(page.getByText('Isi nama lokasi, minimal 2 huruf.')).toBeVisible();
  await expect(page.getByText('Isi nama kota atau kabupaten, minimal 2 huruf.')).toBeVisible();
  expect(calls.some((c) => c.key === `POST ${R}`)).toBe(false);

  await page.getByLabel('Nama lokasi').fill('Pasar Wage');
  await page.getByLabel('Kota / kabupaten').fill('Banyumas');
  await checkScreen(page);
  await send(page);
  await expect(page.getByText('Langkah 2 dari 4')).toBeVisible();
  expect(calls.find((c) => c.key === `POST ${R}`)?.body).toEqual({
    name: 'Sri Wahyuni',
    phone: '+6281234567890',
    storeName: 'Sayur Bu Sri',
    customMarketName: 'Pasar Wage',
    customMarketCity: 'Banyumas',
    stall: 'Los 7 blok C',
    goodsCategory: 'sayur_buah',
  });
});

test('shows nama_toko_dipakai under the store name field without advancing to the photo step', async ({ page }) => {
  const message = 'Nama toko sudah dipakai lapak lain. Pakai nama lain.';
  await mockApi(page, {
    ...routes,
    [`POST ${R}`]: () => refused(409, 'nama_toko_dipakai', message),
  });
  await page.goto('/daftar');
  await fill(page);
  await send(page);

  await expect(page.getByText('Langkah 1 dari 4')).toBeVisible();
  const storeField = page.getByLabel('Nama toko');
  await expect(storeField).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(message)).toBeVisible();
});

import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkScreen } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const TINY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
const registration = (n: number, storeName: string) => ({
  id: uuid(100 + n), name: 'Sri Wahyuni', phone: `+62813000000${n}`, storeName, marketName: 'Pasar Legi', customMarketCity: null, isNewMarket: false,
  goodsCategory: 'sayur_buah', referralCode: n === 1 ? 'PASAR01' : null, status: 'menunggu_verifikasi',
  otpVerifiedAt: '2026-12-07T01:05:00.000Z', createdAt: '2026-12-07T01:00:00.000Z',
  warnings: [],
  stall: 'B-12',
  location: { latitude: -7.5666, longitude: 110.8166 },
  hasPhoto: true,
});
const first = registration(1, 'Sayur Bu Sri');
const second = registration(2, 'Warung Pak Joko');
const third = registration(3, 'Bumbu Mbak Rini');

const me: Responder = () => ok(apiSchema.meResponse, { user: admin, stores: [] });
const queue: Responder = (_request, url) => {
  if (url.searchParams.get('status') === 'ditolak') {
    return ok(apiSchema.adminRegistrationList, { items: [], nextCursor: null });
  }
  return url.searchParams.get('cursor')
    ? ok(apiSchema.adminRegistrationList, { items: [third], nextCursor: null })
    : ok(apiSchema.adminRegistrationList, { items: [first, second], nextCursor: second.id });
};
const totp: Responder = () => ok(apiSchema.totpState, { verified: true });
const photoReply: Responder = () => ({ status: 200, raw: TINY_PNG, contentType: 'image/png' });
const base = {
  'GET /v1/me': me,
  'GET /v1/admin/totp': totp,
  'GET /v1/admin/merchant-registrations': queue,
  [`GET /v1/admin/merchant-registrations/${first.id}/photo`]: photoReply,
  [`GET /v1/admin/merchant-registrations/${second.id}/photo`]: photoReply,
  [`GET /v1/admin/merchant-registrations/${third.id}/photo`]: photoReply,
  [`GET /v1/admin/merchant-registrations/${first.id}/slug-suggestions`]: () => ok(apiSchema.slugSuggestions, { items: ['sayur-bu-sri', 'sayur-bu-sri-pasar-legi'] }),
  [`GET /v1/admin/merchant-registrations/${second.id}/slug-suggestions`]: () => ok(apiSchema.slugSuggestions, { items: ['warung-pak-joko'] }),
  [`GET /v1/admin/merchant-registrations/${third.id}/slug-suggestions`]: () => ok(apiSchema.slugSuggestions, { items: ['bumbu-mbak-rini'] }),
};
const approve = `POST /v1/admin/merchant-registrations/${first.id}/approve`;
const suggestionsUrl = `GET /v1/admin/merchant-registrations/${first.id}/slug-suggestions`;
const reject = `POST /v1/admin/merchant-registrations/${second.id}/reject`;

test('lists the queue, filters by status and loads the next page', async ({ page }) => {
  const calls = await mockApi(page, base);
  await page.goto('/admin/verifikasi');
  await expect(page.getByRole('heading', { level: 1, name: 'Verifikasi pedagang' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sayur Bu Sri/ })).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/admin-antrean-360.png`, fullPage: true });

  await page.getByRole('button', { name: 'Muat lagi' }).click();
  await expect(page.getByRole('button', { name: /Bumbu Mbak Rini/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sayur Bu Sri/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Muat lagi' })).toBeHidden();
  expect(calls.at(-1)?.url.searchParams.get('cursor')).toBe(second.id);

  await page.getByRole('tab', { name: /Ditolak/ }).click();
  await expect(page.getByText('Belum ada pendaftaran di sini.')).toBeVisible();
});

test('marks a market that is not listed yet, and shows the city that was typed', async ({ page }) => {
  const typed = { ...registration(4, 'Batik Bu Rini'), marketName: 'Pasar Klewer', customMarketCity: 'Surakarta', isNewMarket: true };
  await mockApi(page, {
    ...base,
    'GET /v1/admin/merchant-registrations': () => ok(apiSchema.adminRegistrationList, { items: [typed, first], nextCursor: null }),
  });
  await page.goto('/admin/verifikasi');
  const row = page.getByRole('button', { name: /Batik Bu Rini/ }).first();
  await expect(row).toBeVisible();
  await expect(page.getByText('Lokasi baru')).toHaveCount(1);
  await row.click();
  await expect(page.getByText('Pasar Klewer, Surakarta (belum terdaftar)')).toBeVisible();
});

test('approves with the suggested link, after showing why another link is refused', async ({ page }) => {
  let tries = 0;
  const calls = await mockApi(page, {
    ...base,
    [suggestionsUrl]: () => ok(apiSchema.slugSuggestions, {
      items: tries === 0
        ? ['sayur-bu-sri', 'sayur-bu-sri-pasar-legi']
        : ['sayur-bu-sri-legi', 'sayur-bu-sri-b12'],
    }),
    [approve]: () => (++tries === 1
      ? refused(409, 'slug_dipakai', 'Link toko ini sudah dipakai toko lain. Pilih link lain.')
      : ok(apiSchema.approveResponse, { storeId: uuid(500) })),
  });
  await page.goto('/admin/verifikasi');
  await page.getByRole('button', { name: /Sayur Bu Sri/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Sayur Bu Sri' });
  await expect(sheet.getByText('+628130000001', { exact: true })).toBeVisible();
  await expect(sheet.getByText('PASAR01')).toBeVisible();
  await expect(sheet.getByText('B-12')).toBeVisible();
  await expect(sheet.getByRole('img', { name: 'Foto lapak' })).toBeVisible();
  const mapLink = sheet.getByRole('link', { name: 'Lihat di peta' });
  await expect(mapLink).toHaveAttribute('href', 'https://www.openstreetmap.org/?mlat=-7.5666&mlon=110.8166#map=18/-7.5666/110.8166');
  await expect(mapLink).toHaveAttribute('target', '_blank');
  await expect(mapLink).toHaveAttribute('rel', 'noopener noreferrer');
  await sheet.getByRole('button', { name: 'Perbesar foto lapak' }).click();
  await expect(page.getByRole('dialog', { name: 'Foto lapak diperbesar' })).toBeVisible();
  await page.getByRole('button', { name: 'Tutup foto lapak' }).click();
  await expect(sheet.getByRole('textbox', { name: 'Link toko' })).toHaveValue('sayur-bu-sri');
  await expect(sheet.getByRole('button', { name: 'Pakai: sayur-bu-sri-pasar-legi' })).toBeVisible();
  await checkScreen(page, 'dialog');
  await page.screenshot({ path: `${SCREENSHOTS}/admin-detail-360.png` });

  await sheet.getByRole('button', { name: 'Setujui' }).click();
  await expect(sheet.getByRole('alert')).toContainText('Link toko ini sudah dipakai toko lain.');
  await expect(sheet.getByRole('button', { name: 'Pakai: sayur-bu-sri-legi' })).toBeVisible();

  await sheet.getByRole('textbox', { name: 'Link toko' }).fill('Salah Link');
  await sheet.getByRole('button', { name: 'Setujui' }).click();
  await expect(sheet.getByText('Link toko hanya boleh huruf kecil, angka, dan tanda hubung.')).toBeVisible();
  expect(calls.filter((c) => c.key === approve)).toHaveLength(1);

  await sheet.getByRole('button', { name: 'Pakai: sayur-bu-sri-legi' }).click();
  await expect(sheet.getByRole('textbox', { name: 'Link toko' })).toHaveValue('sayur-bu-sri-legi');
  await sheet.getByRole('button', { name: 'Setujui' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Sayur Bu Sri disetujui.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Sayur Bu Sri/ })).toBeHidden();
  expect(calls.filter((c) => c.key === approve).at(-1)?.body).toEqual({ slug: 'sayur-bu-sri-legi' });
});

test('rejects with a reason', async ({ page }) => {
  const calls = await mockApi(page, { ...base, [reject]: () => ({ status: 204 }) });
  await page.goto('/admin/verifikasi');
  await page.getByRole('button', { name: /Warung Pak Joko/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Tolak', exact: true }).click();
  await sheet.getByRole('button', { name: 'Kirim penolakan' }).click();
  await expect(sheet.getByText('Tulis alasannya, minimal 3 huruf.')).toBeVisible();
  await checkScreen(page, 'dialog');
  await page.screenshot({ path: `${SCREENSHOTS}/admin-tolak-360.png` });

  await sheet.getByLabel('Alasan penolakan').fill('Nama pasar tidak sesuai.');
  await sheet.getByRole('button', { name: 'Kirim penolakan' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Warung Pak Joko ditolak.')).toBeVisible();
  expect(calls.find((c) => c.key === reject)?.body).toEqual({ reason: 'Nama pasar tidak sesuai.' });
});

test('reloads the queue when someone else already decided', async ({ page }) => {
  const calls = await mockApi(page, {
    ...base, [approve]: () => refused(409, 'sudah_diproses', 'Pendaftaran ini sudah disetujui.'),
  });
  await page.goto('/admin/verifikasi');
  await page.getByRole('button', { name: /Sayur Bu Sri/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Setujui' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Pendaftaran ini sudah disetujui.')).toBeVisible();
  await expect.poll(() => calls.filter((c) => c.key === 'GET /v1/admin/merchant-registrations').length).toBe(2);
});

test('asks a signed-out visitor to sign in', async ({ page }) => {
  await mockApi(page, { 'GET /v1/me': () => refused(401, 'perlu_masuk', 'Silakan masuk dulu.') });
  await page.goto('/admin/verifikasi');
  await expect(page.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/admin/masuk?next=/admin/verifikasi');
  await checkScreen(page);
});

test('tells a non-admin kindly and lets them change account', async ({ page }) => {
  const calls = await mockApi(page, {
    'GET /v1/me': () => ok(apiSchema.meResponse, { user: { ...admin, isPlatformAdmin: false }, stores: [] }),
    'POST /v1/auth/logout': () => ({ status: 204 }),
  });
  await page.goto('/admin/verifikasi');
  await expect(page.getByText('Halaman ini khusus admin')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Masuk dengan nomor lain' }).click();
  await expect(page).toHaveURL(/\/admin\/masuk\?next=\/admin\/verifikasi$/);
  expect(calls.some((c) => c.key === 'GET /v1/admin/merchant-registrations')).toBe(false);
});

test('shows registration warnings as hints without blocking the queue at 360px', async ({ page }) => {
  const warned = {
    ...registration(5, 'Sayur Bu Sari'),
    stall: null,
    location: null,
    hasPhoto: false,
    warnings: [
      { code: 'nama_toko_mirip' as const, detail: 'Sayur Bu Sri' },
      { code: 'nomor_pernah_ditolak' as const, detail: null },
      { code: 'nomor_mirip' as const, detail: null },
      { code: 'perangkat_sama' as const, detail: null },
      { code: 'tanpa_titik_lokasi' as const, detail: null },
    ],
  };
  await mockApi(page, {
    ...base,
    'GET /v1/admin/merchant-registrations': () => ok(apiSchema.adminRegistrationList, { items: [warned], nextCursor: null }),
  });
  await page.goto('/admin/verifikasi');
  await expect(page.getByText('Tanda ini hanya petunjuk. Keputusan tetap di tangan Anda.')).toBeVisible();
  await expect(page.getByText('Nama toko mirip dengan "Sayur Bu Sri". Cek apakah ini lapak yang sama.')).toBeVisible();
  await expect(page.getByText('Nomor ini pernah ditolak sebelumnya.')).toBeVisible();
  await expect(page.getByText('Nomor ini mirip dengan nomor lain yang sudah terdaftar.')).toBeVisible();
  await expect(page.getByText('Beberapa pendaftaran datang dari tempat yang sama dalam 24 jam.')).toBeVisible();
  await expect(page.getByText('Pendaftar tidak mengirim titik di peta.')).toBeVisible();
  await checkScreen(page);

  await page.getByRole('button', { name: /Sayur Bu Sari/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Sayur Bu Sari' });
  await expect(sheet.getByText('Tidak ada foto')).toBeVisible();
  await expect(sheet.getByText('Tanpa lokasi')).toBeVisible();
});

test('keeps the sheet open and shows the API message when approve answers 409 nama_toko_dipakai', async ({ page }) => {
  const message = 'Nama toko sudah dipakai lapak lain.';
  await mockApi(page, {
    ...base,
    [approve]: () => refused(409, 'nama_toko_dipakai', message),
  });
  await page.goto('/admin/verifikasi');
  await page.getByRole('button', { name: /Sayur Bu Sri/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Sayur Bu Sri' });
  await sheet.getByRole('button', { name: 'Setujui' }).click();

  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('alert')).toContainText(message);
});

test('fills Link toko with the first API suggestion and lets the admin pick another suggestion', async ({ page }) => {
  await mockApi(page, {
    ...base,
    [suggestionsUrl]: () => ok(apiSchema.slugSuggestions, { items: ['sayur-bu-sri-pasar-legi', 'sayur-bu-sri-b12'] }),
  });
  await page.goto('/admin/verifikasi');
  await page.getByRole('button', { name: /Sayur Bu Sri/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Sayur Bu Sri' });

  await expect(sheet.getByRole('textbox', { name: 'Link toko' })).toHaveValue('sayur-bu-sri-pasar-legi');
  await expect(sheet.getByRole('button', { name: 'Pakai: sayur-bu-sri-b12' })).toBeVisible();
  await checkScreen(page, 'dialog');

  await sheet.getByRole('button', { name: 'Pakai: sayur-bu-sri-b12' }).click();
  await expect(sheet.getByRole('textbox', { name: 'Link toko' })).toHaveValue('sayur-bu-sri-b12');
});

test('falls back to local suggestSlug without error when slug suggestions request fails', async ({ page }) => {
  await mockApi(page, {
    ...base,
    [suggestionsUrl]: () => refused(500, 'server_bermasalah', 'Gagal memuat saran.'),
  });
  await page.goto('/admin/verifikasi');
  await page.getByRole('button', { name: /Sayur Bu Sri/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Sayur Bu Sri' });

  await expect(sheet.getByRole('textbox', { name: 'Link toko' })).toHaveValue('sayur-bu-sri');
  await expect(sheet.getByRole('alert')).toHaveCount(0);
});

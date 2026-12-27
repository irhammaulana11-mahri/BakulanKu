/** W-07d stage 3c-4: the store's own WhatsApp session on "Lainnya": set with a code, tested by the worker, released. The key never comes back. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import {
  checkA11y, fail, me, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath, type Routes,
} from './support/merchant';

const NONE = apiSchema.waSettings.parse({ configured: false, provider: null, sessionId: null, baseUrl: null, timeoutMs: null, status: null, testedAt: null });
const UNTESTED = apiSchema.waSettings.parse({ configured: true, provider: 'wazap', sessionId: 'lapak_bu-sri', baseUrl: null, timeoutMs: null, status: 'belum_diuji', testedAt: null });
const CONNECTED = apiSchema.waSettings.parse({ configured: true, provider: 'wazap', sessionId: 'lapak_bu-sri', baseUrl: null, timeoutMs: null, status: 'terhubung', testedAt: '2026-12-10T05:00:00.000Z' });
const FAILED = apiSchema.waSettings.parse({ configured: true, provider: 'wazap', sessionId: 'lapak_bu-sri', baseUrl: null, timeoutMs: null, status: 'gagal', testedAt: '2026-12-10T05:00:00.000Z' });
const SETTINGS = apiSchema.storeSettings.parse({ acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: null });
const NEEDS_CODE = () => fail(403, 'reauth_required', 'Konfirmasi dulu dengan kode WhatsApp yang kami kirim ke nomor Anda.');
const OTP = { resendAfterSeconds: 45, expiresInSeconds: 300 };
// The answers have a `status` field, so they go in `body`: the mock would take them for an HTTP status.
const reply = (body: unknown) => ({ body });
const URL = (suffix = '') => storePath(`/wa-settings${suffix}`);

function routes(overrides: Routes = {}): Routes {
  return merchantRoutes({
    [`GET ${storePath('/settings')}`]: () => SETTINGS,
    [`GET ${storePath('/bank-account')}`]: () => apiSchema.bankAccount.parse({ configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null }),
    [`GET ${storePath('/orders')}`]: () => ({ items: [], nextCursor: null }),
    // A store's own WhatsApp session is a Juragan feature.
    'GET /v1/me': () => me({ plan: 'juragan' }),
    ...overrides,
  });
}
const section = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'WhatsApp lapak' });
async function openWaTab(page: import('@playwright/test').Page) {
  await page.goto('/pedagang/lainnya');
  await page.getByRole('tab', { name: 'WhatsApp' }).click();
}
const writes = (calls: Awaited<ReturnType<typeof mockApi>>, method: string, suffix = '') => calls.filter((c) => c.method === method && c.path.endsWith(`/wa-settings${suffix}`));

test('a store with no session sees where its messages go, sets one, and the key never shows again', async ({ page }) => {
  let saved = false;
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(saved ? UNTESTED : NONE),
    [`PUT ${URL()}`]: () => { saved = true; return reply(UNTESTED); },
  }));
  await openWaTab(page);
  await expect(section(page).getByText('lewat WhatsApp BakulanKu')).toBeVisible();
  await section(page).getByRole('button', { name: 'Pasang WhatsApp lapak' }).click();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/wa-lapak-360.png`, fullPage: true });

  await expect(section(page).getByLabel('Kunci API WAZAP')).toHaveAttribute('type', 'password');
  await section(page).getByLabel('ID sesi WAZAP').fill(' lapak_bu-sri ');
  await section(page).getByLabel('Kunci API WAZAP').fill('kunci-rahasia-123');
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Uji kirim dulu' })).toBeVisible();
  await expect(section(page).getByText('Belum diuji')).toBeVisible();
  await expect(section(page).getByText('masih lewat WhatsApp BakulanKu sampai sesi ini lolos uji kirim')).toBeVisible();
  expect(writes(calls, 'PUT').map((c) => c.body)).toEqual([{ provider: 'wazap', sessionId: 'lapak_bu-sri', apiKey: 'kunci-rahasia-123' }]);
  await expect(page.getByText('kunci-rahasia-123')).toHaveCount(0);
});

test('does not send a session with a bad id or a key with a space, and says what is wrong', async ({ page }) => {
  const calls = await mockApi(page, routes({ [`GET ${URL()}`]: () => reply(NONE) }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Pasang WhatsApp lapak' }).click();
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Isi ID sesi' })).toBeVisible();
  await section(page).getByLabel('ID sesi WAZAP').fill('a/b');
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'hanya boleh huruf' })).toBeVisible();
  await section(page).getByLabel('ID sesi WAZAP').fill('lapak-1');
  await section(page).getByLabel('Kunci API WAZAP').fill('ada spasi di sini');
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'tidak boleh ada spasi' })).toBeVisible();
  expect(writes(calls, 'PUT')).toHaveLength(0);
});

test('changing the session asks for the WhatsApp code, then goes through once', async ({ page }) => {
  let confirmed = false;
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(CONNECTED),
    'POST /v1/auth/reauth/request': () => OTP,
    'POST /v1/auth/reauth/verify': () => { confirmed = true; return { reauthUntil: '2026-12-10T05:05:00.000Z' }; },
    [`PUT ${URL()}`]: () => (confirmed ? reply(UNTESTED) : NEEDS_CODE()),
  }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Ganti sesi' }).click();
  await expect(section(page).getByLabel('ID sesi WAZAP')).toHaveValue('lapak_bu-sri');
  await expect(section(page).getByLabel('Kunci API WAZAP')).toHaveValue('');
  await section(page).getByLabel('Kunci API WAZAP').fill('kunci-baru-98765');
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();
  const confirm = page.locator('dialog[open]', { hasText: 'Verifikasi Keamanan' });
  await confirm.getByLabel('Kode 6 angka').fill('123456');
  await confirm.getByRole('button', { name: 'Konfirmasi' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sesi disimpan' })).toBeVisible();
  expect(writes(calls, 'PUT')).toHaveLength(2);
  await expect(section(page).getByText('Belum diuji')).toBeVisible();
});

test('the test runs in the worker: it says so, waits, and shows the result', async ({ page }) => {
  let tested = false;
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(tested ? CONNECTED : UNTESTED),
    [`POST ${URL('/test')}`]: () => { tested = true; return { queued: true }; },
  }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Uji kirim ke nomor saya' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'nomor WhatsApp Anda sendiri' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Uji berhasil' })).toBeVisible({ timeout: 10_000 });
  await expect(section(page).getByText('Tersambung')).toBeVisible();
  await expect(section(page).getByText('dikirim lewat sesi WhatsApp lapak Anda')).toBeVisible();
  expect(writes(calls, 'POST', '/test')).toHaveLength(1);
});

test('a failed test says the session was refused, and that messages go through BakulanKu meanwhile', async ({ page }) => {
  let tested = false;
  await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(tested ? FAILED : UNTESTED),
    [`POST ${URL('/test')}`]: () => { tested = true; return { queued: true }; },
  }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Uji kirim ke nomor saya' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Uji gagal' })).toBeVisible({ timeout: 10_000 });
  await expect(section(page).getByText('Sementara, pesan ke pembeli lewat WhatsApp BakulanKu')).toBeVisible();
});

test('a test started too soon is refused with the server\'s message', async ({ page }) => {
  await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(UNTESTED),
    [`POST ${URL('/test')}`]: () => fail(429, 'terlalu_sering', 'Uji WhatsApp baru saja dijalankan. Tunggu semenit lalu coba lagi.'),
  }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Uji kirim ke nomor saya' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Tunggu semenit' })).toBeVisible();
});

test('releasing asks first, then goes back to BakulanKu\'s own WhatsApp', async ({ page }) => {
  let released = false;
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(released ? NONE : CONNECTED),
    [`DELETE ${URL()}`]: () => { released = true; return reply(NONE); },
  }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Lepas sesi' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Lepas sesi WhatsApp lapak?' });
  await expect(dialog).toBeVisible();
  expect(writes(calls, 'DELETE')).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Batal' }).click();
  await expect(dialog).toHaveCount(0);
  await section(page).getByRole('button', { name: 'Lepas sesi' }).click();
  await dialog.getByRole('button', { name: 'Ya, lepas sesi' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sesi WhatsApp lapak dilepas' })).toBeVisible();
  expect(writes(calls, 'DELETE')).toHaveLength(1);
});

test('shows the session but no way to change it to someone without the change permission, and nothing to staff', async ({ page }) => {
  await mockApi(page, routes({
    'GET /v1/me': () => me({ plan: 'juragan', permissions: ['pesanan.lihat', 'produk.lihat', 'toko.pengaturan'] }),
    [`GET ${URL()}`]: () => reply(CONNECTED),
  }));
  await openWaTab(page);
  await expect(section(page).getByText('lapak_bu-sri')).toBeVisible();
  // The owner's own test needs no change permission: it only sends one message to the owner's number.
  await expect(section(page).getByRole('button', { name: 'Uji kirim ke nomor saya' })).toBeVisible();
  await expect(section(page).getByRole('button', { name: 'Ganti sesi' })).toHaveCount(0);
  await expect(section(page).getByRole('button', { name: 'Lepas sesi' })).toHaveCount(0);

});

test('a Pedagang store is told this is Juragan and has nothing to set', async ({ page }) => {
  await mockApi(page, routes({ 'GET /v1/me': () => me({ plan: 'pedagang' }), [`GET ${URL()}`]: () => reply(NONE) }));
  await openWaTab(page);
  await expect(section(page).getByText('WhatsApp lapak sendiri')).toBeVisible();
  await expect(section(page).getByText(/paket Juragan/)).toBeVisible();
  await expect(section(page).getByRole('button', { name: 'Pasang WhatsApp lapak' })).toHaveCount(0);
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
});

test('a store that left Juragan with a session set can still release it, but not change or test it', async ({ page }) => {
  await mockApi(page, routes({ 'GET /v1/me': () => me({ plan: 'pedagang' }), [`GET ${URL()}`]: () => reply(CONNECTED) }));
  await openWaTab(page);
  await expect(section(page).getByText('lapak_bu-sri')).toBeVisible();
  await expect(section(page).getByText(/paket Juragan/)).toBeVisible();
  await expect(section(page).getByRole('button', { name: 'Lepas sesi' })).toBeVisible();
  await expect(section(page).getByRole('button', { name: 'Ganti sesi' })).toHaveCount(0);
  await expect(section(page).getByRole('button', { name: 'Uji kirim ke nomor saya' })).toHaveCount(0);
});

test('staff do not see the section at all, and the app does not ask for it', async ({ page }) => {
  const calls = await mockApi(page, routes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'produk.lihat']) }));
  await page.goto('/pedagang/lainnya');
  await expect(page.getByRole('link', { name: 'Bagikan ke WhatsApp' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'WhatsApp lapak' })).toHaveCount(0);
  expect(calls.some((c) => c.path.endsWith('/wa-settings'))).toBe(false);
});

test('the connected and failed views fit 360px, have large targets and no accessibility violations', async ({ page }) => {
  await mockApi(page, routes({ [`GET ${URL()}`]: () => reply(FAILED) }));
  await openWaTab(page);
  await expect(section(page).getByText('Gagal', { exact: true })).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await section(page).getByRole('button', { name: 'Lepas sesi' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Lepas sesi WhatsApp lapak?' })).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
});

test('while a test runs the session cannot be replaced or released, and a result that never comes is said so', async ({ page }) => {
  await page.clock.install();
  await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(UNTESTED),
    [`POST ${URL('/test')}`]: () => ({ status: 202, body: { queued: true } }),
  }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Uji kirim ke nomor saya' }).click();
  await expect(section(page).getByRole('button', { name: 'Ganti sesi' })).toBeDisabled();
  await expect(section(page).getByRole('button', { name: 'Lepas sesi' })).toBeDisabled();
  // Each look at the result waits two seconds and then asks; let the page's clock run them one after another.
  for (let look = 0; look < 17; look += 1) {
    await page.clock.runFor(2_000);
    await page.waitForTimeout(80);
  }
  await expect(page.getByRole('status').filter({ hasText: 'Hasil uji belum masuk' })).toBeVisible();
  await expect(section(page).getByRole('button', { name: 'Ganti sesi' })).toBeEnabled();
});

const STAR_UNTESTED = apiSchema.waSettings.parse({ configured: true, provider: 'starsender', sessionId: null, baseUrl: 'https://api.contoh.id/api', timeoutMs: 20000, status: 'belum_diuji', testedAt: null });

test('chooses StarSender: no session id, only a key, and the summary names the gateway and the host', async ({ page }) => {
  let saved = false;
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(saved ? STAR_UNTESTED : NONE),
    [`PUT ${URL()}`]: () => { saved = true; return reply(STAR_UNTESTED); },
  }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Pasang WhatsApp lapak' }).click();
  await expect(section(page).getByLabel('Layanan WhatsApp')).toHaveValue('wazap');
  await expect(section(page).getByLabel('ID sesi')).toBeVisible();
  await section(page).getByLabel('Layanan WhatsApp').selectOption('starsender');
  await expect(section(page).getByLabel('ID sesi')).toHaveCount(0);
  await expect(section(page).getByLabel('Kunci API perangkat StarSender')).toHaveAttribute('type', 'password');
  await expect(section(page).getByLabel('Alamat API (opsional)')).toHaveAttribute('placeholder', 'https://api.starsender.online/api');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/wa-lapak-starsender-360.png`, fullPage: true });

  await section(page).getByLabel('Kunci API perangkat StarSender').fill('kunci-perangkat-123');
  await section(page).getByLabel('Alamat API (opsional)').fill(' https://api.contoh.id/api ');
  await section(page).getByLabel('Batas waktu tunggu (detik)').fill('20');
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();

  await expect(section(page).getByText('StarSender', { exact: true }).first()).toBeVisible();
  await expect(section(page).getByText('api.contoh.id', { exact: true })).toBeVisible();
  // Nothing of the path, and no session id row for a gateway that has none.
  await expect(section(page).getByText('ID sesi', { exact: true })).toHaveCount(0);
  expect(writes(calls, 'PUT').map((c) => c.body)).toEqual([{ provider: 'starsender', baseUrl: 'https://api.contoh.id/api', timeoutMs: 20000, apiKey: 'kunci-perangkat-123' }]);
  await expect(page.getByText('kunci-perangkat-123')).toHaveCount(0);
});

test('does not send an address that is not a public https name, or a time limit out of range', async ({ page }) => {
  const calls = await mockApi(page, routes({ [`GET ${URL()}`]: () => reply(NONE) }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Pasang WhatsApp lapak' }).click();
  await section(page).getByLabel('Layanan WhatsApp').selectOption('starsender');
  await section(page).getByLabel('Kunci API perangkat StarSender').fill('kunci-perangkat-123');
  for (const address of ['http://api.contoh.id/api', 'https://localhost/api', 'https://10.0.0.5/api', 'https://169.254.169.254/latest']) {
    await section(page).getByLabel('Alamat API (opsional)').fill(address);
    await section(page).getByRole('button', { name: 'Simpan sesi' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Alamat API harus diawali https://' })).toBeVisible();
  }
  await section(page).getByLabel('Alamat API (opsional)').fill('');
  await section(page).getByLabel('Batas waktu tunggu (detik)').fill('90');
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Batas waktu 1 sampai 60 detik' })).toBeVisible();
  expect(writes(calls, 'PUT')).toHaveLength(0);
});

test('a failed StarSender test names StarSender, and an editor opened on it starts with its settings', async ({ page }) => {
  await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply({ ...STAR_UNTESTED, status: 'gagal', testedAt: '2026-12-10T05:00:00.000Z' }),
  }));
  await openWaTab(page);
  await expect(section(page).getByText('Gagal', { exact: true })).toBeVisible();
  await section(page).getByRole('button', { name: 'Ganti sesi' }).click();
  await expect(section(page).getByLabel('Layanan WhatsApp')).toHaveValue('starsender');
  await expect(section(page).getByLabel('Alamat API (opsional)')).toHaveValue('https://api.contoh.id/api');
  await expect(section(page).getByLabel('Batas waktu tunggu (detik)')).toHaveValue('20');
  // The key is never shown again: it has to be typed anew.
  await expect(section(page).getByLabel('Kunci API perangkat StarSender')).toHaveValue('');
});

test('chooses WatZap (a number key next to the account key) and Fonnte (only a token)', async ({ page }) => {
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => reply(NONE),
    [`PUT ${URL()}`]: () => reply(apiSchema.waSettings.parse({ configured: true, provider: 'watzap', sessionId: 'NUMBERKEY1', baseUrl: null, timeoutMs: null, status: 'belum_diuji', testedAt: null })),
  }));
  await openWaTab(page);
  await section(page).getByRole('button', { name: 'Pasang WhatsApp lapak' }).click();
  await section(page).getByLabel('Layanan WhatsApp').selectOption('fonnte');
  await expect(section(page).getByLabel('ID sesi')).toHaveCount(0);
  await expect(section(page).getByLabel('Token perangkat Fonnte')).toHaveAttribute('type', 'password');
  await section(page).getByLabel('Layanan WhatsApp').selectOption('watzap');
  await expect(section(page).getByLabel('Number Key WatZap')).toBeVisible();
  await expect(section(page).getByLabel('API Key akun WatZap')).toHaveAttribute('type', 'password');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  // The number key is needed before anything is sent.
  await section(page).getByLabel('API Key akun WatZap').fill('kunci-akun-123');
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Isi Number Key' })).toBeVisible();
  expect(writes(calls, 'PUT')).toHaveLength(0);
  await section(page).getByLabel('Number Key WatZap').fill('NUMBERKEY1');
  await section(page).getByRole('button', { name: 'Simpan sesi' }).click();
  await expect(section(page).getByText('NUMBERKEY1', { exact: true })).toBeVisible();
  expect(writes(calls, 'PUT').map((c) => c.body)).toEqual([{ provider: 'watzap', sessionId: 'NUMBERKEY1', apiKey: 'kunci-akun-123' }]);
});

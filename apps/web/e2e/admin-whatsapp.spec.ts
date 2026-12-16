/** The admin page "Pengaturan WhatsApp": choose the gateway, save its settings, test it, switch it on. */
import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, checkScreen, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

type Wazap = { configured: boolean; baseUrl: string | null; sessionId: string | null; keySet: boolean; status: 'belum_diuji' | 'terhubung' | 'gagal' | null; testedAt: string | null; active: boolean };
const EMPTY: Wazap = { configured: false, baseUrl: null, sessionId: null, keySet: false, status: null, testedAt: null, active: false };

const list = (wazap: Wazap, outboxActive = false) => ({
  activeId: wazap.active ? 'wazap' : outboxActive ? 'outbox' : null,
  gateways: [
    { id: 'wazap', available: true, devOnly: false, timeoutMs: wazap.configured ? 15000 : null, ...wazap },
    { id: 'cloud_api', available: false, devOnly: false, configured: false, baseUrl: null, sessionId: null, timeoutMs: null, keySet: false, status: null, testedAt: null, active: false },
    { id: 'outbox', available: true, devOnly: true, configured: outboxActive, baseUrl: null, sessionId: null, timeoutMs: null, keySet: false, status: outboxActive ? 'terhubung' : null, testedAt: null, active: outboxActive },
  ],
});
const answer = (wazap: Wazap) => ok(apiSchema.waGatewayList, list(wazap));

/** A server with the state kept in the test, so a save, a test and a switch show up on the next read. */
function routes(initial: Wazap = EMPTY) {
  let wazap = { ...initial };
  const table: Record<string, Responder> = {
    'GET /v1/me': () => ok(apiSchema.meResponse, { user: { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true }, stores: [] }),
    'GET /v1/admin/totp': () => ok(apiSchema.totpState, { verified: true }),
    'GET /v1/admin/merchant-registrations': () => ok(apiSchema.adminRegistrationList, { items: [], nextCursor: null }),
    'GET /v1/admin/settings': () => ok(apiSchema.platformSettings, { supportPhone: null, appName: null, description: null, picEmail: null, updatedAt: '2026-12-07T05:00:00.000Z' }),
    'GET /v1/admin/platform/prices': () => ok(apiSchema.planPriceList, {
      items: [
        { plan: 'pedagang', cycle: 'bulanan', amount: 29000, updatedAt: null },
        { plan: 'pedagang', cycle: 'tahunan', amount: null, updatedAt: null },
        { plan: 'juragan', cycle: 'bulanan', amount: 59000, updatedAt: null },
        { plan: 'juragan', cycle: 'tahunan', amount: null, updatedAt: null },
      ],
    }),
    'GET /v1/admin/platform/bank-account': () => ok(apiSchema.platformBankAccount, { configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null }),
    'GET /v1/admin/wa-gateways': () => answer(wazap),
    'PUT /v1/admin/wa-gateways/wazap': (request) => {
      const body = request.postDataJSON();
      wazap = { configured: true, baseUrl: body.baseUrl, sessionId: body.sessionId, keySet: wazap.keySet || Boolean(body.apiKey), status: 'belum_diuji', testedAt: null, active: false };
      return answer(wazap);
    },
    'POST /v1/admin/wa-gateways/wazap/test': () => {
      // The worker answers a moment later: the next read shows the result.
      wazap = { ...wazap, status: 'terhubung', testedAt: '2026-12-10T03:00:00.000Z' };
      return ok(apiSchema.waTestQueued, { queued: true }, 202);
    },
    'POST /v1/admin/wa-gateways/wazap/activate': () => { wazap = { ...wazap, active: true }; return answer(wazap); },
    'POST /v1/admin/wa-gateways/deactivate': () => { wazap = { ...wazap, active: false }; return answer(wazap); },
  };
  return table;
}
const FILLED: Wazap = { configured: true, baseUrl: 'https://api-wazap.bolinggo.org/api/v1', sessionId: 'sesi-1', keySet: true, status: 'belum_diuji', testedAt: null, active: false };

async function fillFirstSetup(page: import('@playwright/test').Page) {
  await page.getByLabel('ID sesi').fill('sesi-1');
  await page.getByLabel('Kunci API').fill('wzp_rahasia_12345');
}

test('opens from the admin menu and shows the server default while no gateway is active', async ({ page }) => {
  await mockApi(page, routes());
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Buka menu admin' }).click();
  await page.getByRole('button', { name: 'Sistem' }).click();
  await page.getByRole('link', { name: 'Pengaturan', exact: true }).click();
  await page.getByRole('tab', { name: 'WhatsApp Gateway' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pengaturan Platform' })).toBeVisible();
  await page.getByRole('button', { name: 'Buka menu admin' }).click();
  await expect(page.getByRole('link', { name: 'Pengaturan', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Tutup menu' }).click();
  await expect(page.getByText('Saat ini sistem memakai pengaturan bawaan server yang dipasang pengelola server sebagai jalur utama dan cadangan.')).toBeVisible();
  await expect(page.getByLabel('Alamat API')).toHaveValue('https://api-wazap.bolinggo.org/api/v1');
  await expect(page.getByText('Belum tersedia', { exact: true })).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/admin-whatsapp-360.png`, fullPage: true });
});

test('saves the first setup, tests it, switches it on, and goes back to the server default', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/admin/pengaturan?tab=whatsapp');
  await fillFirstSetup(page);
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Tersimpan. Lanjutkan uji kirim sebelum mengaktifkan gateway.')).toBeVisible();
  expect(calls.find((c) => c.key.startsWith('PUT'))?.body).toEqual({
    baseUrl: 'https://api-wazap.bolinggo.org/api/v1', sessionId: 'sesi-1', apiKey: 'wzp_rahasia_12345', timeoutMs: 15000,
  });
  // The key field is emptied after saving, and the page never shows it again.
  await expect(page.getByLabel('Kunci API')).toHaveValue('');
  await expect(page.getByText(/Sudah tersimpan dan tidak dapat ditampilkan lagi/)).toBeVisible();

  const use = page.getByRole('button', { name: 'Pakai gateway ini' }).first();
  await expect(use).toBeDisabled();
  await page.getByRole('button', { name: 'Uji kirim ke nomor saya' }).click();
  await expect(page.getByText(/Lolos uji\. Cek WhatsApp Anda/)).toBeVisible({ timeout: 10_000 });
  await expect(use).toBeEnabled();
  await use.click();
  await page.getByRole('button', { name: 'Ya, aktifkan' }).click();
  await expect(page.getByText('Aktif mengirim pesan')).toBeVisible();
  await expect(page.getByText('Dipakai', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Kembali ke bawaan server' }).click();
  await page.getByRole('button', { name: 'Ya, kembalikan' }).click();
  await expect(page.getByText('Saat ini sistem memakai pengaturan bawaan server yang dipasang pengelola server sebagai jalur utama dan cadangan.')).toBeVisible();
});

test('leaves the key out of the request when it is already stored and the field is empty', async ({ page }) => {
  const calls = await mockApi(page, routes(FILLED));
  await page.goto('/admin/pengaturan?tab=whatsapp');
  await page.getByLabel('ID sesi').fill('sesi-2');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Tersimpan. Lanjutkan uji kirim sebelum mengaktifkan gateway.')).toBeVisible();
  expect(calls.find((c) => c.key.startsWith('PUT'))?.body).toEqual({ baseUrl: FILLED.baseUrl, sessionId: 'sesi-2', timeoutMs: 15000 });
});

test('explains a wrong address, a missing key and a bad session without sending anything', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/admin/pengaturan?tab=whatsapp');
  await page.getByLabel('Alamat API').fill('http://10.0.0.5/api');
  await page.getByLabel('ID sesi').fill('sesi lain!');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Alamat harus diawali https://')).toBeVisible();
  await expect(page.getByText('ID sesi 1 sampai 64 karakter')).toBeVisible();
  await expect(page.getByText('Isi kunci API untuk pengaturan pertama')).toBeVisible();
  expect(calls.filter((c) => c.key.startsWith('PUT'))).toHaveLength(0);
});

test('says so when the test fails, and keeps the gateway off', async ({ page }) => {
  const table = routes(FILLED);
  table['POST /v1/admin/wa-gateways/wazap/test'] = () => ok(apiSchema.waTestQueued, { queued: true }, 202);
  let reads = 0;
  table['GET /v1/admin/wa-gateways'] = () => {
    reads += 1;
    return answer(reads > 1 ? { ...FILLED, status: 'gagal', testedAt: '2026-12-10T03:00:00.000Z' } : FILLED);
  };
  await mockApi(page, table);
  await page.goto('/admin/whatsapp');
  await page.getByRole('button', { name: 'Uji kirim ke nomor saya' }).click();
  await expect(page.getByText(/Gagal diuji\. Periksa pengaturan/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Pakai gateway ini' }).first()).toBeDisabled();
});

test('shows the server\'s refusal and asks to sign in again when the session ended', async ({ page }) => {
  const table = routes(FILLED);
  table['PUT /v1/admin/wa-gateways/wazap'] = () => refused(503, 'wa_lapak_belum_aktif', 'Kunci gateway belum bisa disimpan di server ini.');
  await mockApi(page, table);
  await page.goto('/admin/pengaturan?tab=whatsapp');
  await page.getByLabel('Kunci API').fill('wzp_kunci_baru_123');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Kunci gateway belum bisa disimpan di server ini.')).toBeVisible();

  table['POST /v1/admin/wa-gateways/wazap/test'] = () => refused(401, 'belum_masuk', 'Silakan masuk dulu.');
  await page.getByRole('button', { name: 'Uji kirim ke nomor saya' }).click();
  await expect(page.getByText('Silakan masuk dulu')).toBeVisible();
});

for (const width of [1440, 768, 360]) {
  test(`fits ${width}px: no sideways scroll, big touch targets, accessible`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page, routes(FILLED));
    await page.goto('/admin/whatsapp');
    await expect(page.getByLabel('Alamat API')).toBeVisible();
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
    await targetSizes(page, 'main');
    await checkA11y(page);
  });
}

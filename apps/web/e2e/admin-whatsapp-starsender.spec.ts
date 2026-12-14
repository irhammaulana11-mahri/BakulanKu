/** The admin page "Pengaturan WhatsApp" with StarSender: only a key is needed, there is no session id, and the same test and switch apply. */
import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkScreen } from './checks';
import { mockApi, ok, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

type Star = { configured: boolean; baseUrl: string | null; keySet: boolean; status: 'belum_diuji' | 'terhubung' | 'gagal' | null; testedAt: string | null; active: boolean };
const EMPTY: Star = { configured: false, baseUrl: null, keySet: false, status: null, testedAt: null, active: false };

// Only StarSender is a keyed gateway in this list, so the labels on the page are unique.
const list = (star: Star) => ({
  activeId: star.active ? 'starsender' : null,
  gateways: [
    { id: 'starsender', available: true, devOnly: false, sessionId: null, timeoutMs: star.configured ? 15000 : null, ...star },
    { id: 'cloud_api', available: false, devOnly: false, configured: false, baseUrl: null, sessionId: null, timeoutMs: null, keySet: false, status: null, testedAt: null, active: false },
    { id: 'outbox', available: true, devOnly: true, configured: false, baseUrl: null, sessionId: null, timeoutMs: null, keySet: false, status: null, testedAt: null, active: false },
  ],
});
const answer = (star: Star) => ok(apiSchema.waGatewayList, list(star));

function routes(initial: Star = EMPTY) {
  let star = { ...initial };
  const table: Record<string, Responder> = {
    'GET /v1/me': () => ok(apiSchema.meResponse, { user: { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true }, stores: [] }),
    'GET /v1/admin/totp': () => ok(apiSchema.totpState, { verified: true }),
    'GET /v1/admin/merchant-registrations': () => ok(apiSchema.adminRegistrationList, { items: [], nextCursor: null }),
    'GET /v1/admin/wa-gateways': () => answer(star),
    'PUT /v1/admin/wa-gateways/starsender': (request) => {
      const body = request.postDataJSON();
      star = { configured: true, baseUrl: body.baseUrl ?? 'https://api.starsender.online/api', keySet: star.keySet || Boolean(body.apiKey), status: 'belum_diuji', testedAt: null, active: false };
      return answer(star);
    },
    'POST /v1/admin/wa-gateways/starsender/test': () => {
      star = { ...star, status: 'terhubung', testedAt: '2026-12-10T03:00:00.000Z' };
      return ok(apiSchema.waTestQueued, { queued: true }, 202);
    },
    'POST /v1/admin/wa-gateways/starsender/activate': () => { star = { ...star, active: true }; return answer(star); },
    'POST /v1/admin/wa-gateways/deactivate': () => { star = { ...star, active: false }; return answer(star); },
  };
  return table;
}

test('asks StarSender for a key only, with no session id, and sends no address when it is left empty', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/admin/whatsapp');
  await expect(page.getByRole('heading', { name: 'StarSender' })).toBeVisible();
  await expect(page.getByLabel('ID sesi')).toHaveCount(0);
  await expect(page.getByLabel('Alamat API')).toHaveValue('');
  await expect(page.getByLabel('Alamat API')).toHaveAttribute('placeholder', 'https://api.starsender.online/api');
  await page.getByLabel('Kunci API perangkat').fill('ss_rahasia_perangkat_1');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Tersimpan. Lanjutkan uji kirim sebelum mengaktifkan gateway.')).toBeVisible();
  expect(calls.find((c) => c.key.startsWith('PUT'))?.body).toEqual({ apiKey: 'ss_rahasia_perangkat_1', timeoutMs: 15000 });
  await expect(page.getByLabel('Kunci API perangkat')).toHaveValue('');
  await expect(page.getByText('ss_rahasia_perangkat_1')).toHaveCount(0);
});

test('refuses to save without a key the first time, and an address that is not https', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/admin/whatsapp');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText('Isi kunci API untuk pengaturan pertama')).toBeVisible();
  await page.getByLabel('Kunci API perangkat').fill('ss_rahasia_perangkat_1');
  await page.getByLabel('Alamat API').fill('http://api.contoh.id/api');
  await page.getByRole('button', { name: 'Simpan pengaturan', exact: true }).click();
  await expect(page.getByText(/https/).first()).toBeVisible();
  expect(calls.filter((c) => c.key.startsWith('PUT'))).toHaveLength(0);
});

test('tests it, switches it on, and goes back to the server default', async ({ page }) => {
  await mockApi(page, routes({ configured: true, baseUrl: 'https://api.starsender.online/api', keySet: true, status: 'belum_diuji', testedAt: null, active: false }));
  await page.goto('/admin/whatsapp');
  await expect(page.getByRole('button', { name: 'Pakai gateway ini' }).first()).toBeDisabled();
  await page.getByRole('button', { name: 'Uji kirim ke nomor saya' }).click();
  await expect(page.getByText(/Lolos uji/).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Pakai gateway ini' }).first().click();
  await page.getByRole('button', { name: 'Ya, aktifkan' }).click();
  await expect(page.getByText('Aktif mengirim pesan')).toBeVisible();
  await expect(page.getByText('Dipakai', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Kembali ke bawaan server' }).click();
  await page.getByRole('button', { name: 'Ya, kembalikan' }).click();
  await expect(page.getByText('Saat ini sistem memakai pengaturan bawaan server yang dipasang pengelola server sebagai jalur utama dan cadangan.')).toBeVisible();
});

test('fits 360px, has large targets and no accessibility violations', async ({ page }) => {
  await mockApi(page, routes());
  await page.goto('/admin/whatsapp');
  await expect(page.getByRole('heading', { name: 'StarSender' })).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/admin-whatsapp-starsender-360.png`, fullPage: true });
});

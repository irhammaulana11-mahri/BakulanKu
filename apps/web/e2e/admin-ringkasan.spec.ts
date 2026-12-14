/** W-07c UI: the admin's summary page, counts only. */
import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const summary = {
  generatedAt: '2026-12-09T05:00:00.000Z', timezone: 'Asia/Jakarta' as const,
  stores: { total: 12, active: 10, inactive: 2, byPlan: { pemula: 7, pedagang: 4, juragan: 1 }, trialsEndingIn7Days: 3 },
  registrations: { waiting: 4, waitingForCode: 2, oldestWaitingAt: '2026-12-07T01:00:00.000Z', decidedToday: { approved: 1, rejected: 2 }, receivedToday: 5 },
  users: { total: 31 }, audit: { refusedToday: 6 },
  whatsapp: { state: 'terputus' as const, since: '2026-12-09T03:00:00.000Z', sentToday: 12, failedToday: 3 },
  dailyActivity: [
    { date: '2026-12-03', transactions: 12, activeStores: 5 },
    { date: '2026-12-04', transactions: 18, activeStores: 6 },
    { date: '2026-12-05', transactions: 15, activeStores: 6 },
    { date: '2026-12-06', transactions: 22, activeStores: 8 },
    { date: '2026-12-07', transactions: 19, activeStores: 7 },
    { date: '2026-12-08', transactions: 25, activeStores: 9 },
    { date: '2026-12-09', transactions: 28, activeStores: 10 },
  ],
};
const base = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
};

async function layout(page: Page, width: number) {
  expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  expect((await targetSizes(page, 'main')).filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
  await checkA11y(page);
}

for (const size of [{ width: 360, height: 740 }, { width: 1365, height: 800 }] as const) {
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test('shows the counts, the day in WIB, and no money or orders', async ({ page }) => {
      await mockApi(page, {
        ...base, 'GET /v1/admin/summary': (() => ok(apiSchema.adminSummary, summary)) as Responder,
        'GET /v1/admin/whatsapp-failures': (() => ok(apiSchema.adminWaFailures, { items: [
          { at: '2026-12-09T04:00:00.000Z', kind: 'pesanan', storeName: 'Lapak Bu Sri', reason: 'SESSION_UNAVAILABLE' },
          { at: '2026-12-09T03:00:00.000Z', kind: null, storeName: null, reason: 'INVALID_NUMBER' },
        ] })) as Responder,
      });
      await page.goto('/admin/ringkasan');
      await expect(page.getByRole('heading', { level: 1, name: 'Dashboard Platform' })).toBeVisible();
      await expect(page.getByText(/menurut WIB/)).toBeVisible();
      await expect(page.getByText('Pengiriman WhatsApp', { exact: true }).locator('..')).toContainText('Terputus');
  await expect(page.getByText(/Hari ini: 12 terkirim, 3 gagal/)).toBeVisible();
  await expect(page.getByText('Perlu diperiksa', { exact: true }).locator('..')).toContainText(/^Perlu diperiksa\s*4/);
      await expect(page.getByText(/Tertua sejak/)).toBeVisible();
      await expect(page.getByRole('listitem').filter({ hasText: 'Paket Juragan' })).toContainText(/^Paket Juragan\s*1\b/);
      await expect(page.locator('main').getByRole('link', { name: 'Buka antrean' })).toHaveAttribute('href', '/admin/verifikasi');
      await expect(page.getByRole('region', { name: 'Pesan WhatsApp yang gagal terkirim' })).toContainText('Lapak Bu Sri');
      await expect(page.getByRole('region', { name: 'Pesan WhatsApp yang gagal terkirim' })).toContainText('Sesi WhatsApp tidak tersambung');
      await expect(page.getByRole('region', { name: 'Pesan WhatsApp yang gagal terkirim' })).toContainText('Nomor tidak dikenal WhatsApp');
      await expect(page.locator('main').getByRole('link', { name: 'Lihat toko' })).toHaveAttribute('href', '/admin/toko');
      await expect(page.locator('main').getByRole('link', { name: 'Catatan audit' })).toHaveAttribute('href', '/admin/audit');
      await expect(page.locator('main')).not.toContainText(/Rp\s?\d|pesanan hari ini|omzet/i);
      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-ringkasan-${size.width}.png`, fullPage: true });
    });
  });
}

test('offers a retry when the numbers fail to load', async ({ page }) => {
  let calls = 0;
  await mockApi(page, {
    ...base,
    'GET /v1/admin/summary': (() => (++calls === 1 ? refused(500, 'galat', 'Gagal memuat.') : ok(apiSchema.adminSummary, summary))) as Responder,
  });
  await page.goto('/admin/ringkasan');
  await page.getByRole('button', { name: /coba lagi/i }).click();
  await expect(page.getByText('Pengguna terdaftar')).toBeVisible();
});

test('sends a signed-out visitor to sign in and back', async ({ page }) => {
  await mockApi(page, { 'GET /v1/me': (() => refused(401, 'perlu_masuk', 'Silakan masuk.')) as Responder });
  await page.goto('/admin/ringkasan');
  await expect(page.getByRole('link', { name: /masuk/i }).first()).toHaveAttribute('href', /next=\/admin$/);
});

test('asks for the authenticator code when it has run out', async ({ page }) => {
  await mockApi(page, {
    'GET /v1/me': base['GET /v1/me'],
    'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
    'GET /v1/admin/summary': (() => refused(403, 'perlu_totp', 'Masukkan kode authenticator.')) as Responder,
  });
  await page.goto('/admin/ringkasan');
  await expect(page.getByLabel(/kode/i).first()).toBeVisible();
  await expect(page.getByText('Pengguna terdaftar')).toHaveCount(0);
});

test('says nothing about the oldest registration when none is waiting', async ({ page }) => {
  const empty = { ...summary, registrations: { ...summary.registrations, waiting: 0, oldestWaitingAt: null } };
  await mockApi(page, { ...base, 'GET /v1/admin/summary': (() => ok(apiSchema.adminSummary, empty)) as Responder });
  await page.goto('/admin/ringkasan');
  await expect(page.getByText('Perlu diperiksa', { exact: true })).toBeVisible();
  await expect(page.getByText(/Tertua sejak/)).toHaveCount(0);
});

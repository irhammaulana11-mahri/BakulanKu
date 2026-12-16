/** W-18 UI: support access on a store's detail page, then the order counts of today. */
import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const store = {
  id: uuid(10), slug: 'sayur-bu-sri', name: 'Sayur Bu Sri', marketName: 'Pasar Legi', status: 'aktif', plan: 'pedagang',
  owner: null, createdAt: '2026-12-07T01:00:00.000Z', stall: 'Blok A 12', trialEndsAt: null, acceptsOnlineOrders: true, deactivatedBy: null, deactivationReason: null, delivery: { enabled: false, radiusKm: null, fee: 0 }, memberCount: 2, productCount: 14,
  rating: { average: null, count: 0 },
};
const base = `/v1/admin/stores/${store.id}`;
const grant = {
  id: uuid(50), storeId: store.id, ticketNumber: 'TKT-1042', reason: 'Pedagang tidak bisa masuk',
  createdAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T07:00:00.000Z',
};
const orders = {
  storeId: store.id, generatedAt: '2026-12-09T05:00:00.000Z', timezone: 'Asia/Jakarta', total: 6,
  byStatus: { baru: 1, konfirmasi_harga: 0, menunggu_bayar: 0, bayar_saat_ambil: 2, disiapkan: 0, siap_diambil: 0, selesai: 3, dibatalkan: 0, bill_terbuka: 0 },
};
const common = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
  [`GET ${base}`]: (() => ok(apiSchema.adminStore, store)) as Responder,
};

async function layout(page: Page, width: number) {
  expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  expect((await targetSizes(page, 'body')).filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
  await checkA11y(page);
}

for (const size of [{ width: 360, height: 740 }, { width: 1365, height: 800 }] as const) {
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test('opens an access with a ticket and a reason, then shows the counts of today', async ({ page }) => {
      let active: typeof grant | null = null;
      const calls = await mockApi(page, {
        ...common,
        [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active })) as Responder,
        [`POST ${base}/support-access`]: (() => {
          active = grant;
          return ok(apiSchema.supportAccess, grant, 201);
        }) as Responder,
        [`GET ${base}/orders-today`]: (() => ok(apiSchema.adminStoreOrdersToday, orders)) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Akses Support' }).click();
      await expect(page.getByRole('heading', { name: 'Akses bantuan' })).toBeVisible();
      // No counts before an access exists.
      await expect(page.getByRole('heading', { name: 'Pesanan hari ini' })).toHaveCount(0);
      expect(calls.some((c) => c.key === `GET ${base}/orders-today`)).toBe(false);
      await layout(page, size.width);

      // The ticket box starts with a suggestion the admin may replace; an emptied box and an empty reason are refused in the browser.
      await expect(page.getByLabel('Nomor tiket')).toHaveValue(/^TKT-\d{8}-\d{4}$/);
      await page.getByLabel('Nomor tiket').fill('');
      await page.getByRole('button', { name: 'Buka akses bantuan' }).click();
      await expect(page.getByText('Isi nomor tiket')).toBeVisible();
      await expect(page.getByText('Tulis alasan, minimal 5 huruf')).toBeVisible();
      expect(calls.some((c) => c.key === `POST ${base}/support-access`)).toBe(false);

      await page.getByLabel('Nomor tiket').fill(' TKT-1042 ');
      await page.getByLabel('Alasan').fill('Pedagang tidak bisa masuk');
      await page.getByLabel('Lama akses').click();
      await page.getByRole('listbox', { name: 'Lama akses' }).getByRole('option', { name: '2 jam' }).click();
      await page.getByRole('button', { name: 'Buka akses bantuan' }).click();

      await expect(page.getByRole('heading', { name: 'Pesanan hari ini' })).toBeVisible();
      await expect(page.getByText(/Akses bantuan aktif sampai/)).toBeVisible();
      await expect(page.getByText('Selesai', { exact: true }).locator('..')).toContainText(/Selesai\s*3/);
      await expect(page.getByText('Bayar saat ambil', { exact: true }).locator('..')).toContainText(/2/);
      await expect(page.getByText(/Asia\/Jakarta/)).toBeVisible();
      expect(calls.find((c) => c.key === `POST ${base}/support-access`)?.body).toEqual({ ticketNumber: 'TKT-1042', reason: 'Pedagang tidak bisa masuk', hours: 2 });
      // Counts only: no buyer, no amount.
      await expect(page.locator('section[aria-labelledby="orders-today"]')).not.toContainText(/Rp\s?\d|\+62|pembeli|Bu Sri/i);
      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-akses-bantuan-${size.width}.png`, fullPage: true });
    });
  });
}

test('shows the counts straight away when an access already lasts', async ({ page }) => {
  await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: grant })) as Responder,
    [`GET ${base}/orders-today`]: (() => ok(apiSchema.adminStoreOrdersToday, orders)) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await expect(page.getByRole('heading', { name: 'Pesanan hari ini' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buka akses bantuan' })).toHaveCount(0);
});

test('goes back to the form when the access has ended while the page was open', async ({ page }) => {
  await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: grant })) as Responder,
    [`GET ${base}/orders-today`]: (() => refused(403, 'akses_support_diperlukan', 'Buka akses bantuan untuk toko ini dulu.')) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await expect(page.getByRole('button', { name: 'Buka akses bantuan' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pesanan hari ini' })).toHaveCount(0);
});

test('shows the reason when the API refuses to open an access', async ({ page }) => {
  await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: null })) as Responder,
    [`POST ${base}/support-access`]: (() => refused(404, 'toko_tidak_terdaftar', 'Toko tidak ditemukan.')) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await page.getByLabel('Nomor tiket').fill('TKT-1');
  await page.getByLabel('Alasan').fill('Alasan yang cukup');
  await page.getByRole('button', { name: 'Buka akses bantuan' }).click();
  await expect(page.getByText('Toko tidak ditemukan.')).toBeVisible();
});

test('asks for the authenticator code again when it has run out while reading the counts', async ({ page }) => {
  await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: grant })) as Responder,
    [`GET ${base}/orders-today`]: (() => refused(403, 'perlu_totp', 'Masukkan kode authenticator.')) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await expect(page.getByLabel(/kode/i).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pesanan hari ini' })).toHaveCount(0);
});

test('keeps the numbers and says so when reading them again fails, and reads them again on retry', async ({ page }) => {
  let reads = 0;
  await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: grant })) as Responder,
    [`GET ${base}/orders-today`]: (() => (++reads === 2 ? refused(500, 'server_bermasalah', 'Terjadi masalah.') : ok(apiSchema.adminStoreOrdersToday, orders))) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await expect(page.getByRole('heading', { name: 'Pesanan hari ini' })).toBeVisible();
  await page.getByRole('button', { name: 'Muat ulang' }).click();
  await expect(page.getByText('Terjadi masalah.')).toBeVisible();
  await expect(page.getByText('6 pesanan')).toBeVisible();
  await page.getByRole('button', { name: /coba lagi/i }).click();
  await expect(page.getByText('Terjadi masalah.')).toHaveCount(0);
  expect(reads).toBe(3);
});

test('reads the counts once per page view, not again by itself', async ({ page }) => {
  let reads = 0;
  await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: grant })) as Responder,
    [`GET ${base}/orders-today`]: (() => { reads += 1; return ok(apiSchema.adminStoreOrdersToday, orders); }) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await expect(page.getByRole('heading', { name: 'Pesanan hari ini' })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(reads).toBe(1);
});

test('offers a retry when the access state cannot be loaded', async ({ page }) => {
  let calls = 0;
  await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => (++calls === 1 ? refused(500, 'server_bermasalah', 'Terjadi masalah.') : ok(apiSchema.supportAccessState, { active: null }))) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await page.getByRole('button', { name: /coba lagi/i }).click();
  await expect(page.getByRole('button', { name: 'Buka akses bantuan' })).toBeVisible();
});

test('refuses a reason that is too short and a ticket of spaces only, sending nothing', async ({ page }) => {
  const calls = await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: null })) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await page.getByLabel('Nomor tiket').fill('   ');
  await page.getByLabel('Alasan').fill('oke');
  await page.getByRole('button', { name: 'Buka akses bantuan' }).click();
  await expect(page.getByText('Isi nomor tiket')).toBeVisible();
  await expect(page.getByText('Tulis alasan, minimal 5 huruf')).toBeVisible();
  expect(calls.some((c) => c.key === `POST ${base}/support-access`)).toBe(false);
});

test('asks for the authenticator code again when opening an access finds it has run out', async ({ page }) => {
  await mockApi(page, {
    ...common,
    [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: null })) as Responder,
    [`POST ${base}/support-access`]: (() => refused(403, 'perlu_totp', 'Masukkan kode authenticator.')) as Responder,
  });
  await page.goto(`/admin/toko/${store.id}`);
  await page.getByRole('tab', { name: 'Akses Support' }).click();
  await page.getByLabel('Nomor tiket').fill('TKT-1');
  await page.getByLabel('Alasan').fill('Alasan yang cukup');
  await page.getByRole('button', { name: 'Buka akses bantuan' }).click();
  await expect(page.getByLabel(/kode/i).first()).toBeVisible();
});

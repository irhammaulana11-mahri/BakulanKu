/** W-07d UI: plan and invoices on a store's detail page, and the manual, audited change of the plan. */
import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const store = {
  id: uuid(10), slug: 'sayur-bu-sri', name: 'Sayur Bu Sri', marketName: 'Pasar Legi', status: 'aktif', plan: 'pemula',
  owner: null, createdAt: '2026-12-07T01:00:00.000Z', stall: 'Blok A 12', trialEndsAt: '2026-12-31T16:59:59.000Z', acceptsOnlineOrders: true, deactivatedBy: null, deactivationReason: null, delivery: { enabled: false, radiusKm: null, fee: 0 }, memberCount: 2, productCount: 14,
  rating: { average: null, count: 0 },
};
const base = `/v1/admin/stores/${store.id}`;
const subscription = {
  storeId: store.id, plan: 'pemula', cycle: 'bulanan', trialEndsAt: '2026-12-31T16:59:59.000Z', periodEndsAt: null, effectivePlan: 'pedagang',
  invoices: [
    { id: uuid(60), plan: 'pedagang', amount: 29000, status: 'lunas', periodStart: '2026-11-01', periodEnd: '2026-11-30', dueDate: '2026-11-01', paidAt: '2026-11-02T03:00:00.000Z' },
    { id: uuid(61), plan: 'pedagang', amount: 29000, status: 'belum_dibayar', periodStart: '2026-12-01', periodEnd: '2026-12-31', dueDate: '2026-12-01', paidAt: null },
  ],
};
const common = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
  [`GET ${base}`]: (() => ok(apiSchema.adminStore, store)) as Responder,
  [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: null })) as Responder,
};

async function layout(page: Page, width: number) {
  expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  expect((await targetSizes(page, 'body')).filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
  await checkA11y(page);
}

for (const size of [{ width: 360, height: 740 }, { width: 1365, height: 800 }] as const) {
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test('says so when a paid plan has run out and the store applies Pemula (W-07d, stage 2)', async ({ page }) => {
      const lapsed = { ...subscription, plan: 'pedagang', trialEndsAt: null, periodEndsAt: '2026-11-20T16:59:59.000Z', effectivePlan: 'pemula' };
      const lapsedStore = { ...store, plan: 'pedagang', trialEndsAt: null, periodEndsAt: lapsed.periodEndsAt, effectivePlan: 'pemula' };
      await mockApi(page, {
        ...common, [`GET ${base}`]: (() => ok(apiSchema.adminStore, lapsedStore)) as Responder,
        [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, lapsed)) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await expect(page.getByText('Pemula (masa berlaku habis)', { exact: true })).toBeVisible();
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      const panel = page.getByRole('region', { name: 'Paket Langganan' });
      await expect(panel.getByText('Pedagang (Bulanan)', { exact: true })).toBeVisible();
      await expect(panel.getByText('Pemula (masa berlaku habis)')).toBeVisible();
      await expect(panel.getByText('(masa coba)')).toHaveCount(0);
      await layout(page, size.width);
    });

    test('shows the plan that is paid for and the one that applies, and the invoices', async ({ page }) => {
      await mockApi(page, { ...common, [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, subscription)) as Responder });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      const planPanel = page.getByRole('region', { name: 'Paket Langganan' });
      const invoicePanel = page.getByRole('region', { name: 'Tagihan' });
      await expect(planPanel.getByText('Pemula (Bulanan)', { exact: true })).toBeVisible();
      await expect(planPanel.getByText('Pedagang (masa coba)')).toBeVisible();
      await expect(planPanel.getByText('Tanpa batas')).toBeVisible();
      await expect(invoicePanel.getByText('Rp29.000')).toHaveCount(2);
      await expect(invoicePanel.getByText('Lunas', { exact: true })).toBeVisible();
      await expect(invoicePanel.getByText('Belum dibayar')).toBeVisible();
      await expect(planPanel.getByText('Pembayaran langganan tidak dilakukan otomatis lewat aplikasi')).toBeVisible();
      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-paket-${size.width}.png`, fullPage: true });
    });

    test('changes the plan with a ticket and a reason, and shows the new state', async ({ page }) => {
      let current = subscription as ResponseOf<'getAdminSubscription'>;
      const calls = await mockApi(page, {
        ...common,
        [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, current)) as Responder,
        [`POST ${base}/subscription/change`]: (() => {
          current = { ...current, plan: 'pedagang', trialEndsAt: null, periodEndsAt: '2027-01-31T16:59:59.000Z', effectivePlan: 'pedagang' };
          return ok(apiSchema.adminSubscription, current);
        }) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await page.getByRole('button', { name: 'Ubah paket' }).click();
      const sheet = page.locator('dialog[open]');
      await expect(sheet.getByText('Paket Pemula (Bulanan) menjadi Pemula (Bulanan)')).toHaveCount(0);
      await sheet.getByLabel('Paket', { exact: true }).click();
      await sheet.getByRole('listbox', { name: 'Paket' }).getByRole('option', { name: 'Pedagang' }).click();
      await expect(sheet.getByText('Paket Pemula (Bulanan) menjadi Pedagang (Bulanan).')).toBeVisible();
      await sheet.getByLabel('Berlaku sampai tanggal').fill('2027-01-31');
      await expect(sheet.getByLabel('Nomor tiket')).toHaveValue(/^TKT-\d{8}-\d{4}$/);
      await sheet.getByLabel('Nomor tiket').fill('');
      await sheet.getByRole('button', { name: 'Simpan perubahan' }).click();
      await expect(sheet.getByText('Isi nomor tiket')).toBeVisible();
      await expect(sheet.getByText('Tulis alasan, minimal 5 huruf')).toBeVisible();
      await sheet.getByLabel('Nomor tiket').fill('TKT-2001');
      await sheet.getByLabel('Alasan').fill('Pedagang sudah transfer, belum ada tagihan');
      await layout(page, size.width);
      await sheet.getByRole('button', { name: 'Simpan perubahan' }).click();

      await expect(sheet).toBeHidden();
      await expect(page.getByText('Paket toko sudah diubah dan tercatat di audit.')).toBeVisible();
      await expect(page.getByText('Pedagang (Bulanan)').first()).toBeVisible();
      // The line at the top of the page follows the change without reading the store again (that would be audited again).
      await expect(page.getByText('Pedagang', { exact: true }).first()).toBeVisible();
      expect(calls.filter((c) => c.key === `GET ${base}`)).toHaveLength(1);
      const sent = calls.find((c) => c.key === `POST ${base}/subscription/change`)?.body;
      expect(sent).toEqual({
        plan: 'pedagang', cycle: 'bulanan', periodEndsAt: '2027-01-31T16:59:59.000Z',
        ticketNumber: 'TKT-2001', reason: 'Pedagang sudah transfer, belum ada tagihan',
      });
    });

    test('sets the end of a trial for Pemula, and no paid period goes with it', async ({ page }) => {
      const calls = await mockApi(page, {
        ...common,
        [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, subscription)) as Responder,
        [`POST ${base}/subscription/change`]: (() => ok(apiSchema.adminSubscription, { ...subscription, trialEndsAt: '2027-02-10T16:59:59.000Z' })) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await page.getByRole('button', { name: 'Ubah paket' }).click();
      const sheet = page.locator('dialog[open]');
      await expect(sheet.getByLabel('Masa coba sampai tanggal')).toHaveValue('2026-12-31');
      await sheet.getByLabel('Masa coba sampai tanggal').fill('2027-02-10');
      await sheet.getByLabel('Nomor tiket').fill('TKT-2003');
      await sheet.getByLabel('Alasan').fill('Perpanjang masa coba sebulan');
      await sheet.getByRole('button', { name: 'Simpan perubahan' }).click();
      await expect(sheet).toBeHidden();
      expect(calls.find((c) => c.key === `POST ${base}/subscription/change`)?.body).toEqual({
        plan: 'pemula', cycle: 'bulanan', trialEndsAt: '2027-02-10T16:59:59.000Z', ticketNumber: 'TKT-2003', reason: 'Perpanjang masa coba sebulan',
      });
    });

    test('says so when nothing would change, and keeps what was typed', async ({ page }) => {
      await mockApi(page, {
        ...common,
        [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, subscription)) as Responder,
        [`POST ${base}/subscription/change`]: (() => refused(400, 'tidak_ada_perubahan', 'Tidak ada yang berubah dari pengaturan paket sekarang.')) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await page.getByRole('button', { name: 'Ubah paket' }).click();
      const sheet = page.locator('dialog[open]');
      await sheet.getByLabel('Nomor tiket').fill('TKT-2002');
      await sheet.getByLabel('Alasan').fill('Cek saja, tidak ada yang berubah');
      await sheet.getByRole('button', { name: 'Simpan perubahan' }).click();
      await expect(sheet.getByText('Tidak ada yang berubah dari pengaturan paket sekarang.')).toBeVisible();
      await expect(sheet.getByLabel('Alasan')).toHaveValue('Cek saja, tidak ada yang berubah');
    });

    test('a store without invoices says so, and an error in loading can be retried', async ({ page }) => {
      let tries = 0;
      await mockApi(page, {
        ...common,
        [`GET ${base}/subscription`]: (() => {
          tries += 1;
          return tries === 1 ? refused(500, 'server_bermasalah', 'Server sedang bermasalah. Coba lagi sebentar lagi.')
            : ok(apiSchema.adminSubscription, { ...subscription, invoices: [] });
        }) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await page.getByRole('button', { name: 'Coba lagi' }).click();
      const panel = page.getByRole('region', { name: 'Tagihan' });
      await expect(panel.getByText('Belum ada tagihan untuk toko ini.')).toBeVisible();
    });
  });
}

/** W-07d stage 3b-3: an admin issues, settles and cancels invoices of a store, and sets prices and the platform account. */
import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const store = {
  id: uuid(10), slug: 'sayur-bu-sri', name: 'Sayur Bu Sri', marketName: 'Pasar Legi', status: 'aktif', plan: 'pemula',
  owner: null, createdAt: '2026-12-07T01:00:00.000Z', stall: 'Blok A 12', trialEndsAt: null, acceptsOnlineOrders: true, deactivatedBy: null, deactivationReason: null, delivery: { enabled: false, radiusKm: null, fee: 0 }, memberCount: 2, productCount: 14,
  rating: { average: null, count: 0 },
};
const base = `/v1/admin/stores/${store.id}`;
const invoice = (n: number, status: string, extra: object = {}) => ({
  id: uuid(60 + n), plan: 'pedagang', cycle: 'bulanan', amount: 29000, status, periodStart: '2026-12-01', periodEnd: '2027-01-01', dueDate: '2026-12-01',
  paidAt: status === 'lunas' ? '2026-12-02T03:00:00.000Z' : null, reference: null, ...extra,
});
const sub = (invoices: object[], extra: object = {}) => ({
  storeId: store.id, plan: 'pemula', cycle: 'bulanan', trialEndsAt: null, periodEndsAt: null, effectivePlan: 'pemula', invoices, ...extra,
});
const PRICES = (yearly: number | null = null) => ({ items: [
  { plan: 'pedagang', cycle: 'bulanan', amount: 29000, updatedAt: null }, { plan: 'pedagang', cycle: 'tahunan', amount: yearly, updatedAt: null },
  { plan: 'juragan', cycle: 'bulanan', amount: 59000, updatedAt: null }, { plan: 'juragan', cycle: 'tahunan', amount: 0, updatedAt: null },
] });
const common = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
  [`GET ${base}`]: (() => ok(apiSchema.adminStore, store)) as Responder,
  [`GET ${base}/support-access`]: (() => ok(apiSchema.supportAccessState, { active: null })) as Responder,
  'GET /v1/admin/platform/prices': (() => ok(apiSchema.planPriceList, PRICES())) as Responder,
};
const planPanel = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Paket Langganan' });
const invoicePanel = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Tagihan' });
const WHY = async (sheet: import('@playwright/test').Locator) => {
  await sheet.getByLabel('Nomor tiket').fill('TKT-5');
  await sheet.getByLabel('Alasan').fill('Transfer sudah masuk');
};

for (const size of [{ width: 360, height: 740 }, { width: 1365, height: 800 }] as const) {
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test('issues an invoice without typing an amount, and shows the price it will have', async ({ page }) => {
      let current = sub([]) as ResponseOf<'getAdminSubscription'>;
      const calls = await mockApi(page, {
        ...common,
        [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, current)) as Responder,
        [`POST ${base}/invoices`]: ((request) => {
          current = sub([invoice(1, 'belum_dibayar', { periodStart: request.postDataJSON().periodStart })]) as typeof current;
          return ok(apiSchema.adminSubscription, current, 201);
        }) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await invoicePanel(page).getByRole('button', { name: 'Terbitkan tagihan' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText('Jumlah tagihan Rp29.000')).toBeVisible();
      await expect(sheet.getByLabel('Jumlah')).toHaveCount(0);
      expect(await pageWidth(page)).toBeLessThanOrEqual(size.width);
      expect((await targetSizes(page, 'body')).filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
      await checkA11y(page);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-tagihan-terbit-${size.width}.png` });
      // Yearly has no price yet: it cannot be issued, and the page says why.
      await sheet.getByLabel('Siklus').click();
      await sheet.getByRole('listbox', { name: 'Siklus' }).getByRole('option', { name: 'Tahunan' }).click();
      await expect(sheet.getByText('Harga belum diatur')).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Terbitkan tagihan' })).toBeDisabled();
      await sheet.getByLabel('Siklus').click();
      await sheet.getByRole('listbox', { name: 'Siklus' }).getByRole('option', { name: 'Bulanan' }).click();
      await sheet.getByLabel('Periode mulai').fill('2026-12-10');
      await WHY(sheet);
      await sheet.getByRole('button', { name: 'Terbitkan tagihan' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Tagihan diterbitkan' })).toBeVisible();
      const sent = calls.find((c) => c.key === `POST ${base}/invoices`)!.body as Record<string, unknown>;
      expect(sent).toEqual({ plan: 'pedagang', cycle: 'bulanan', periodStart: '2026-12-10', ticketNumber: 'TKT-5', reason: 'Transfer sudah masuk' });
      await expect(invoicePanel(page).getByText('Belum dibayar')).toBeVisible();
    });

    test('marks an invoice paid with a transfer note, and the plan updates', async ({ page }) => {
      let current = sub([invoice(1, 'belum_dibayar')]) as ResponseOf<'getAdminSubscription'>;
      const calls = await mockApi(page, {
        ...common,
        [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, current)) as Responder,
        [`POST ${base}/invoices/${uuid(61)}/mark-paid`]: (() => {
          current = sub([invoice(1, 'lunas', { reference: 'TRF-0912' })], { plan: 'pedagang', effectivePlan: 'pedagang', periodEndsAt: '2027-01-10T05:00:00.000Z' }) as typeof current;
          return ok(apiSchema.adminSubscription, current);
        }) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await invoicePanel(page).getByRole('button', { name: 'Tandai lunas' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText('hanya setelah transfer benar-benar masuk', { exact: false })).toBeVisible();
      await checkA11y(page);
      // No note: nothing is sent.
      await WHY(sheet);
      await sheet.getByRole('button', { name: 'Tandai lunas' }).click();
      await expect(sheet.getByText('Isi catatan transfer')).toBeVisible();
      expect(calls.filter((c) => c.key.includes('mark-paid'))).toHaveLength(0);
      await sheet.getByLabel('Catatan transfer').fill('TRF-0912');
      await sheet.getByRole('button', { name: 'Tandai lunas' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Tagihan ditandai lunas' })).toBeVisible();
      expect(calls.find((c) => c.key.includes('mark-paid'))!.body).toEqual({ reference: 'TRF-0912', ticketNumber: 'TKT-5', reason: 'Transfer sudah masuk' });
      await expect(invoicePanel(page).getByText('Catatan transfer: TRF-0912')).toBeVisible();
      await expect(invoicePanel(page).getByRole('button', { name: 'Tandai lunas' })).toHaveCount(0);
      await expect(planPanel(page).getByText('Pedagang (Bulanan)', { exact: true })).toBeVisible();
    });

    test('cancels an invoice, and a refusal stays in the form with its message', async ({ page }) => {
      let refuse = true;
      const calls = await mockApi(page, {
        ...common,
        [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, sub([invoice(1, 'belum_dibayar')]))) as Responder,
        [`POST ${base}/invoices/${uuid(61)}/cancel`]: (() => (refuse
          ? refused(409, 'tagihan_sudah_selesai', 'Tagihan ini sudah lunas atau dibatalkan, jadi tidak bisa diubah lagi.')
          : ok(apiSchema.adminSubscription, sub([invoice(1, 'batal')])))) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await invoicePanel(page).getByRole('button', { name: 'Batalkan' }).click();
      const sheet = page.getByRole('dialog');
      await WHY(sheet);
      await sheet.getByRole('button', { name: 'Batalkan tagihan' }).click();
      await expect(sheet.getByText('sudah lunas atau dibatalkan')).toBeVisible();
      refuse = false;
      await sheet.getByRole('button', { name: 'Batalkan tagihan' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Tagihan dibatalkan' })).toBeVisible();
      await expect(invoicePanel(page).getByText('Dibatalkan', { exact: true })).toBeVisible();
      expect(calls.filter((c) => c.key.includes('/cancel'))).toHaveLength(2);
    });

    test('a ticket and a reason are needed before anything is sent', async ({ page }) => {
      const calls = await mockApi(page, { ...common, [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, sub([invoice(1, 'belum_dibayar')]))) as Responder });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await invoicePanel(page).getByRole('button', { name: 'Batalkan' }).click();
      await page.getByRole('dialog').getByLabel('Nomor tiket').fill('');
      await page.getByRole('dialog').getByRole('button', { name: 'Batalkan tagihan' }).click();
      await expect(page.getByText('Isi nomor tiket')).toBeVisible();
      await expect(page.getByText('Tulis alasan, minimal 5 huruf')).toBeVisible();
      expect(calls.filter((c) => c.key.startsWith('POST'))).toHaveLength(0);
    });

    test('settings: sets a price, sending only what changed, and saves the platform account without showing the old number', async ({ page }) => {
      let account: object = { configured: true, bankName: 'BCA', accountNumberMasked: '••••3456', accountHolder: 'PT Contoh', updatedAt: '2026-12-09T05:00:00.000Z' };
      const calls = await mockApi(page, {
        ...common,
        'GET /v1/admin/settings': (() => ok(apiSchema.platformSettings, { supportPhone: null, appName: null, description: null, picEmail: null, updatedAt: '2026-12-07T05:00:00.000Z' })) as Responder,
        'GET /v1/admin/platform/bank-account': (() => ok(apiSchema.platformBankAccount, account)) as Responder,
        'PUT /v1/admin/platform/prices': (() => ok(apiSchema.planPriceList, PRICES(290000))) as Responder,
        'PUT /v1/admin/platform/bank-account': ((request) => {
          account = { configured: true, bankName: request.postDataJSON().bankName, accountNumberMasked: '••••1111', accountHolder: 'PT Baru', updatedAt: '2026-12-10T05:00:00.000Z' };
          return ok(apiSchema.platformBankAccount, account);
        }) as Responder,
      });
      await page.goto('/admin/pengaturan?tab=paket');
      const prices = page.getByRole('region', { name: 'Harga paket' });
      await expect(prices.getByLabel('Bulanan').first()).toHaveValue('29000');
      await expect(prices.getByText('Gratis', { exact: true })).toBeVisible();
      expect(await pageWidth(page)).toBeLessThanOrEqual(size.width);
      await checkA11y(page);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-harga-rekening-${size.width}.png`, fullPage: true });
      await prices.getByLabel('Tahunan').first().fill('290.000');
      await WHY(prices);
      await prices.getByRole('button', { name: 'Simpan harga' }).click();
      await expect(prices.getByText('Harga paket tersimpan dan tercatat di audit.')).toBeVisible();
      expect(calls.find((c) => c.key === 'PUT /v1/admin/platform/prices')!.body).toEqual({
        items: [{ plan: 'pedagang', cycle: 'tahunan', amount: 290000 }], ticketNumber: 'TKT-5', reason: 'Transfer sudah masuk',
      });

      await page.getByRole('tab', { name: 'Rekening Penerima' }).click();
      const bank = page.getByRole('region', { name: 'Rekening penerima langganan' });
      await expect(bank.getByRole('complementary', { name: 'Rekening penerima aktif' }).getByText('BCA', { exact: true })).toBeVisible();
      await expect(bank.getByText('••••3456', { exact: true })).toBeVisible();
      await expect(bank.getByText('a.n. PT Contoh', { exact: true })).toBeVisible();
      await expect(bank.getByLabel('Nomor rekening')).toHaveValue('');
      await bank.getByLabel('Nomor rekening').fill('7777 0000-1111');
      await bank.getByLabel('Atas nama').fill('PT Baru');
      await WHY(bank);
      // Without a fresh authenticator code nothing is sent.
      await bank.getByRole('button', { name: 'Simpan rekening' }).click();
      await expect(bank.getByText('Masukkan kode authenticator yang baru (6 angka)')).toBeVisible();
      expect(calls.some((c) => c.key === 'PUT /v1/admin/platform/bank-account')).toBe(false);
      await bank.getByLabel('Kode authenticator yang baru').fill('482 913');
      await bank.getByRole('button', { name: 'Simpan rekening' }).click();
      await expect(bank.getByText('Rekening penerima tersimpan dan tercatat di audit.')).toBeVisible();
      expect(calls.find((c) => c.key === 'PUT /v1/admin/platform/bank-account')!.body).toMatchObject({ accountNumber: '777700001111', accountHolder: 'PT Baru', totpCode: '482913' });
      // The code is used up: the field is empty again.
      await expect(bank.getByLabel('Kode authenticator yang baru')).toHaveValue('');
      await expect(page.getByText('777700001111')).toHaveCount(0);
    });

    test('settings: says what is wrong with a price without sending it', async ({ page }) => {
      const calls = await mockApi(page, {
        ...common,
        'GET /v1/admin/settings': (() => ok(apiSchema.platformSettings, { supportPhone: null, appName: null, description: null, picEmail: null, updatedAt: '2026-12-07T05:00:00.000Z' })) as Responder,
        'GET /v1/admin/platform/bank-account': (() => ok(apiSchema.platformBankAccount, { configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null })) as Responder,
      });
      await page.goto('/admin/pengaturan?tab=paket');
      const prices = page.getByRole('region', { name: 'Harga paket' });
      await WHY(prices);
      await prices.getByRole('button', { name: 'Simpan harga' }).click();
      await expect(prices.getByText('Belum ada harga yang diubah')).toBeVisible();
      await prices.getByLabel('Tahunan').first().fill('12a');
      await prices.getByRole('button', { name: 'Simpan harga' }).click();
      await expect(prices.getByText('Harga hanya boleh angka')).toBeVisible();
      expect(calls.filter((c) => c.key.startsWith('PUT'))).toHaveLength(0);
    });

    test('a price list that does not load can be tried again before issuing', async ({ page }) => {
      let tries = 0;
      await mockApi(page, {
        ...common,
        [`GET ${base}/subscription`]: (() => ok(apiSchema.adminSubscription, sub([]))) as Responder,
        'GET /v1/admin/platform/prices': (() => { tries += 1; return tries === 1 ? refused(500, 'galat', 'Terjadi masalah. Coba lagi.') : ok(apiSchema.planPriceList, PRICES()); }) as Responder,
      });
      await page.goto(`/admin/toko/${store.id}`);
      await page.getByRole('tab', { name: 'Paket & Tagihan' }).click();
      await invoicePanel(page).getByRole('button', { name: 'Terbitkan tagihan' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('alert').filter({ hasText: 'Harga paket belum bisa dimuat' })).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Terbitkan tagihan' })).toBeDisabled();
      await sheet.getByRole('button', { name: 'Coba lagi' }).click();
      await expect(sheet.getByText('Jumlah tagihan Rp29.000')).toBeVisible();
    });

    test('a failed save of the platform account says so, keeps the form and never shows the typed number back', async ({ page }) => {
      await mockApi(page, {
        ...common,
        'GET /v1/admin/settings': (() => ok(apiSchema.platformSettings, { supportPhone: null, appName: null, description: null, picEmail: null, updatedAt: '2026-12-07T05:00:00.000Z' })) as Responder,
        'GET /v1/admin/platform/bank-account': (() => ok(apiSchema.platformBankAccount, { configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null })) as Responder,
        'PUT /v1/admin/platform/bank-account': (() => refused(500, 'galat', 'Terjadi masalah. Coba lagi.')) as Responder,
      });
      await page.goto('/admin/pengaturan?tab=rekening');
      const bank = page.getByRole('region', { name: 'Rekening penerima langganan' });
      await bank.getByLabel('Bank').click();
      await bank.getByRole('listbox', { name: 'Bank' }).getByRole('option', { name: 'BCA' }).click();
      await bank.getByLabel('Nomor rekening').fill('5550123456');
      await bank.getByLabel('Atas nama').fill('PT Contoh');
      await bank.getByLabel('Kode authenticator yang baru').fill('482913');
      await WHY(bank);
      await bank.getByRole('button', { name: 'Simpan rekening' }).click();
      await expect(bank.getByText('Terjadi masalah')).toBeVisible();
      await expect(bank.getByLabel('Kode authenticator yang baru')).toHaveValue('');
      await expect(bank.getByLabel('Nomor rekening')).toHaveValue('5550123456');
      await expect(bank.getByText('Rekening penerima tersimpan')).toHaveCount(0);
    });

    test('asks to sign in again when the session ended while saving a price or marking an invoice', async ({ page }) => {
      await mockApi(page, {
        ...common,
        'GET /v1/admin/settings': (() => ok(apiSchema.platformSettings, { supportPhone: null, appName: null, description: null, picEmail: null, updatedAt: '2026-12-07T05:00:00.000Z' })) as Responder,
        'GET /v1/admin/platform/bank-account': (() => ok(apiSchema.platformBankAccount, { configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null })) as Responder,
        'PUT /v1/admin/platform/prices': (() => refused(401, 'belum_masuk', 'Silakan masuk dulu.')) as Responder,
      });
      await page.goto('/admin/pengaturan?tab=paket');
      const prices = page.getByRole('region', { name: 'Harga paket' });
      await prices.getByLabel('Tahunan').first().fill('290000');
      await WHY(prices);
      await prices.getByRole('button', { name: 'Simpan harga' }).click();
      await expect(page.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/admin/masuk?next=/admin/pengaturan');
    });
  });
}

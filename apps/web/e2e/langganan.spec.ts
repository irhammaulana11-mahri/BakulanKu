/** W-07d stage 3b-3: the owner reads the subscription and where to transfer, on "Lainnya". Nothing is paid in the app. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test, type Page } from '@playwright/test';
import {
  checkA11y, fail, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath, type Routes,
} from './support/merchant';

const SETTINGS = apiSchema.storeSettings.parse({ acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: null });
const BANK = apiSchema.bankAccount.parse({ configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null });
const invoice = (n: number, status: string, extra: object = {}) => ({
  id: `00000000-0000-4000-8000-0000000000${60 + n}`, plan: 'pedagang', cycle: 'bulanan', amount: 29000, status,
  periodStart: '2026-12-01', periodEnd: '2027-01-01', dueDate: '2026-12-08', paidAt: status === 'lunas' ? '2026-11-02T03:00:00.000Z' : null, ...extra,
});
const PAY_TO = { bankName: 'BCA', accountNumber: '5550123456', accountHolder: 'PT Contoh' };
const billing = (extra: object) => apiSchema.merchantBilling.parse({ plan: 'pedagang', cycle: 'bulanan', periodEndsAt: '2026-12-31T16:59:59.000Z', invoices: [], payTo: null, ...extra });

const routes = (overrides: Routes = {}): Routes => merchantRoutes({
  [`GET ${storePath('/settings')}`]: () => SETTINGS,
  [`GET ${storePath('/bank-account')}`]: () => BANK,
  [`GET ${storePath('/billing/requests')}`]: () => ({ prices: [], items: [], payTo: null }),
  ...overrides,
});
const section = (page: Page) => page.getByRole('region', { name: 'Langganan' });

test('shows the plan, the unpaid invoice, and the account to transfer to, without any way to pay in the app', async ({ page }) => {
  await mockApi(page, routes({
    [`GET ${storePath('/billing')}`]: () => billing({ invoices: [invoice(1, 'belum_dibayar'), invoice(2, 'lunas', { periodStart: '2026-11-01', periodEnd: '2026-12-01' })], payTo: PAY_TO }),
  }));
  await page.goto('/pedagang/lainnya?tab=langganan');
  const box = section(page);
  await expect(box.getByText('Siklus Bulanan', { exact: true })).toBeVisible();
  await expect(box.getByText('Instruksi Transfer')).toBeVisible();
  await expect(box.getByText('5550123456')).toBeVisible();
  await expect(box.getByText('PT Contoh')).toBeVisible();
  await expect(box.getByText('Belum dibayar')).toBeVisible();
  await expect(box.getByText('Lunas', { exact: true })).toBeVisible();
  await expect(box.getByText(/Bayar sebelum 8 Des 2026/)).toBeVisible();
  await expect(box.getByText(/tagihan transfer manual oleh admin platform/)).toBeVisible();
  await expect(box.getByRole('button', { name: /bayar sekarang|qris/i })).toHaveCount(0);
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/langganan-360.png`, fullPage: true });
});

test('shows no account when nothing is owed, and says the platform account is not set when it is owed but missing', async ({ page }) => {
  await mockApi(page, routes({ [`GET ${storePath('/billing')}`]: () => billing({ invoices: [invoice(2, 'lunas')] }) }));
  await page.goto('/pedagang/lainnya?tab=langganan');
  await expect(section(page).getByText('Lunas', { exact: true })).toBeVisible();
  await expect(section(page).getByText('Instruksi Transfer')).toHaveCount(0);

  await mockApi(page, routes({ [`GET ${storePath('/billing')}`]: () => billing({ invoices: [invoice(1, 'belum_dibayar')] }) }));
  await page.reload();
  await expect(section(page).getByText('rekening tujuan transfer belum diisi admin')).toBeVisible();
});

test('says there are no invoices yet, and a free plan shows no cycle', async ({ page }) => {
  await mockApi(page, routes({ [`GET ${storePath('/billing')}`]: () => billing({ plan: 'pemula', periodEndsAt: null }) }));
  await page.goto('/pedagang/lainnya?tab=langganan');
  await expect(section(page).getByText('Belum ada tagihan', { exact: true })).toBeVisible();
  await expect(section(page).getByText('Pemula', { exact: true }).first()).toBeVisible();
});

test('copies the account number and says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockApi(page, routes({ [`GET ${storePath('/billing')}`]: () => billing({ invoices: [invoice(1, 'belum_dibayar')], payTo: PAY_TO }) }));
  await page.goto('/pedagang/lainnya?tab=langganan');
  await section(page).getByRole('button', { name: 'Salin nomor rekening' }).click();
  await expect(section(page).getByText('Nomor rekening tujuan disalin.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('5550123456');
});

test('says so when the number cannot be copied, and shows the end of the period and a cancelled invoice without an account', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }));
  await mockApi(page, routes({
    [`GET ${storePath('/billing')}`]: () => billing({ invoices: [invoice(1, 'belum_dibayar'), invoice(3, 'batal', { periodStart: '2026-10-01', periodEnd: '2026-11-01' })], payTo: PAY_TO }),
  }));
  await page.goto('/pedagang/lainnya?tab=langganan');
  await expect(section(page).getByText('31 Des 2026').first()).toBeVisible();
  await expect(section(page).getByText('Dibatalkan', { exact: true })).toBeVisible();
  await section(page).getByRole('button', { name: 'Salin nomor rekening' }).click();
  await expect(section(page).getByText('Nomor belum bisa disalin otomatis')).toBeVisible();
});

test('the account is gone from the page once nothing is owed any more', async ({ page }) => {
  let owed = true;
  await mockApi(page, routes({
    [`GET ${storePath('/billing')}`]: () => (owed ? billing({ invoices: [invoice(1, 'belum_dibayar')], payTo: PAY_TO }) : billing({ invoices: [invoice(1, 'lunas')] })),
  }));
  await page.goto('/pedagang/lainnya?tab=langganan');
  await expect(section(page).getByText('5550123456')).toBeVisible();
  owed = false;
  await page.reload();
  await expect(section(page).getByText('Lunas', { exact: true })).toBeVisible();
  await expect(page.getByText('5550123456')).toHaveCount(0);
});

test('staff do not see the subscription at all, and the app does not ask for it', async ({ page }) => {
  const calls = await mockApi(page, routes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'produk.lihat']) }));
  await page.goto('/pedagang/lainnya?tab=langganan');
  await expect(page.getByRole('link', { name: 'Bagikan ke WhatsApp' })).toBeVisible();
  await expect(section(page)).toHaveCount(0);
  expect(calls.some((c) => c.path.endsWith('/billing'))).toBe(false);
});

test('a failed load can be tried again', async ({ page }) => {
  let tries = 0;
  await mockApi(page, routes({
    [`GET ${storePath('/billing')}`]: () => { tries += 1; return tries === 1 ? fail(500, 'galat', 'Terjadi masalah. Coba lagi.') : billing({}); },
  }));
  await page.goto('/pedagang/lainnya?tab=langganan');
  await section(page).getByRole('button', { name: /Coba lagi/ }).click();
  await expect(section(page).getByText('Siklus Bulanan', { exact: true })).toBeVisible();
});

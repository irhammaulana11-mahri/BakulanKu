/** The cash report for a period, reached from the cash screen. Paid plans only; owner sees it, an employee does not. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, me, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath } from './support/merchant';

const REPORT = apiSchema.cashReport.parse({
  from: '2026-12-01', to: '2026-12-10', moneyIn: 650_000, moneyOut: 410_000, net: 240_000,
  days: [{ date: '2026-12-02', moneyIn: 400_000, moneyOut: 350_000 }, { date: '2026-12-09', moneyIn: 250_000, moneyOut: 60_000 }],
  inByChannel: [{ channel: 'tunai', amount: 500_000 }, { channel: 'qris_di_lapak', amount: 150_000 }],
  outByCategory: [{ category: 'kulakan', amount: 350_000 }, { category: 'transport', amount: 60_000 }],
});
const FILE = Buffer.from('PK-fake-xlsx');
const SUMMARY = apiSchema.cashSummary.parse({ date: '2026-12-10', moneyIn: 0, moneyOut: 0, net: 0, unpaidOrders: 0 });
const base = {
  [`GET ${storePath('/cash/summary')}`]: () => SUMMARY,
  [`GET ${storePath('/cash/entries')}`]: () => ({ items: [], nextCursor: null }),
  [`GET ${storePath('/expenses')}`]: () => ({ items: [], nextCursor: null }),
};

test('the cash screen links to the report, which shows totals, days, channels and kinds, and asks again when the period changes', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ ...base, [`GET ${storePath('/cash/report')}`]: () => REPORT }));
  await page.goto('/pedagang/kas');
  await page.getByRole('link', { name: 'Laporan bulanan' }).click();
  await expect(page.getByRole('heading', { name: 'Laporan kas' })).toBeVisible();
  await expect(page.getByText('Selisih bersih')).toBeVisible();
  await expect(page.getByText(/Masuk Rp\s?400\.000/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Uang masuk menurut cara bayar' })).toBeVisible();
  await expect(page.getByText('Transport')).toBeVisible();
  await expect(page.getByText(/Rekap uang masuk dan keluar/)).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/laporan-kas-360.png`, fullPage: true });
  await page.getByRole('tab', { name: 'Bulan lalu' }).click();
  await expect.poll(() => calls.filter((c) => c.path.endsWith('/cash/report')).length).toBe(2);
  const query = new URL(calls.filter((c) => c.path.endsWith('/cash/report')).at(-1)!.path.split(' ')[1]!, 'http://x');
  expect(query.pathname).toContain('/cash/report');
});

test('an empty period says so, and a failure shows a retry', async ({ page }) => {
  let fail = true;
  await mockApi(page, merchantRoutes({
    ...base,
    [`GET ${storePath('/cash/report')}`]: () => (fail
      ? { status: 500, body: { error: { code: 'galat', message: 'Gagal' } } }
      : { ...REPORT, moneyIn: 0, moneyOut: 0, net: 0, days: [], inByChannel: [], outByCategory: [] }),
  }));
  await page.goto('/pedagang/kas/laporan');
  await expect(page.getByRole('button', { name: /Coba lagi/ })).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: /Coba lagi/ }).click();
  await expect(page.getByText('Belum ada uang masuk atau keluar')).toBeVisible();
});

test('Pemula reads the report too, and an employee without the permission sees no link', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ ...base, 'GET /v1/me': () => me({ plan: 'pemula' }) }));
  await page.goto('/pedagang/kas/laporan');
  await expect(page.getByText('Fitur ini ada di paket Pedagang')).toHaveCount(0);
  await expect.poll(() => calls.filter((c) => c.path.endsWith('/cash/report')).length).toBeGreaterThan(0);

  const other = await page.context().newPage();
  await mockApi(other, merchantRoutes({ ...base, 'GET /v1/me': () => staff(['pesanan.lihat', 'pengeluaran.catat']) }));
  await other.goto('/pedagang/kas');
  await expect(other.getByRole('button', { name: 'Catat pengeluaran' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Laporan bulanan' })).toHaveCount(0);
});

test('a Juragan store downloads the period as an Excel file; a Pedagang store is offered the upgrade instead', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({ ...base, 'GET /v1/me': () => me({ plan: 'juragan' }), [`GET ${storePath('/cash/report')}`]: () => REPORT }));
  await page.route('**/api/v1/merchant/stores/*/cash/export*', (route) => route.fulfill({ status: 200, body: FILE, headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } }));
  await page.goto('/pedagang/kas/laporan');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh Excel' }).click();
  expect((await download).suggestedFilename()).toMatch(/^kas-\d{4}-\d{2}-01-\d{4}-\d{2}-\d{2}\.xlsx$/);
  expect(calls.length).toBeGreaterThan(0);

  const other = await page.context().newPage();
  await mockApi(other, merchantRoutes({ ...base, [`GET ${storePath('/cash/report')}`]: () => REPORT }));
  await other.goto('/pedagang/kas/laporan');
  await expect(other.getByText('Fitur ini ada di paket Juragan')).toBeVisible();
  await expect(other.getByRole('button', { name: 'Unduh Excel' })).toHaveCount(0);
});

test('a refused download shows the reason and keeps the report', async ({ page }) => {
  await mockApi(page, merchantRoutes({ ...base, 'GET /v1/me': () => me({ plan: 'juragan' }), [`GET ${storePath('/cash/report')}`]: () => REPORT }));
  await page.route('**/api/v1/merchant/stores/*/cash/export*', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 'terlalu_banyak_catatan', message: 'Catatan kas pada periode ini terlalu banyak untuk satu berkas. Pilih periode yang lebih pendek.' } }) }));
  await page.goto('/pedagang/kas/laporan');
  await page.getByRole('button', { name: 'Unduh Excel' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'terlalu banyak' })).toBeVisible();
  await expect(page.getByText('Selisih bersih')).toBeVisible();
});

test.describe('all stalls of a Juragan owner', () => {
  const STALLS = apiSchema.stallsCashReport.parse({
    from: '2026-12-01', to: '2026-12-10', moneyIn: 1_000_000, moneyOut: 600_000, net: 400_000,
    stalls: [
      { storeId: '0b9f3f1e-8f4c-4c38-9a53-1f6f0c1c2a10', name: 'Lapak Bu Sri', isMain: true, moneyIn: 650_000, moneyOut: 410_000, net: 240_000 },
      { storeId: '0b9f3f1e-8f4c-4c38-9a53-1f6f0c1c2a11', name: 'Lapak Bu Sri Dua', isMain: false, moneyIn: 350_000, moneyOut: 190_000, net: 160_000 },
    ],
  });
  const juragan = () => {
    const owner = me().stores[0]!;
    return me({ plan: 'juragan', permissions: [...owner.permissions, 'lapak.kelola'] });
  };
  test.use({ viewport: { width: 360, height: 740 } });

  test('adds the stalls together and lists each one, in the same period, without widening the phone screen', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes({
      ...base, 'GET /v1/me': juragan,
      [`GET ${storePath('/cash/report')}`]: () => REPORT,
      [`GET ${storePath('/stalls/cash-report')}`]: () => STALLS,
    }));
    await page.goto('/pedagang/kas/laporan');
    const block = page.getByRole('region', { name: 'Semua lapak Anda' });
    await expect(block).toBeVisible();
    await expect(block).toContainText(/Rp\s?1\.000\.000/);
    await expect(block).toContainText('Lapak Bu Sri Dua');
    await expect(block.getByText('Utama')).toBeVisible();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    await checkA11y(page);
    await page.getByRole('tab', { name: 'Bulan lalu' }).click();
    await expect.poll(() => calls.filter((c) => c.path.includes('/stalls/cash-report')).length).toBe(2);
  });

  test('is not there for a Pedagang owner, and not for a Juragan with a single stall', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes({ ...base, [`GET ${storePath('/cash/report')}`]: () => REPORT }));
    await page.goto('/pedagang/kas/laporan');
    await expect(page.getByText('Selisih bersih').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Semua lapak Anda' })).toHaveCount(0);
    expect(calls.filter((c) => c.path.includes('/stalls/cash-report'))).toEqual([]);
  });

  test('a Juragan with one stall sees no extra block', async ({ page }) => {
    await mockApi(page, merchantRoutes({
      ...base, 'GET /v1/me': juragan,
      [`GET ${storePath('/cash/report')}`]: () => REPORT,
      [`GET ${storePath('/stalls/cash-report')}`]: () => ({ ...STALLS, stalls: STALLS.stalls.slice(0, 1) }),
    }));
    await page.goto('/pedagang/kas/laporan');
    await expect(page.getByText('Selisih bersih').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Semua lapak Anda' })).toHaveCount(0);
  });
});

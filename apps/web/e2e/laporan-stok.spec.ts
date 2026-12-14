/** Stock in/out report: Pedagang & Juragan only, permission stok.lihat, period filter + search + 360px cards. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, id, me, merchantRoutes, mockApi, scrollWidth, smallTargets, staff, storePath } from './support/merchant';

const REPORT = apiSchema.stockReport.parse({
  from: '2026-12-01',
  to: '2026-12-13',
  items: [
    {
      productId: id(101),
      name: 'Beras pandan wangi',
      unit: 'kg',
      opening: '10.000',
      received: '25.000',
      sold: '18.500',
      damaged: '0.500',
      adjustment: '-1.000',
      closing: '15.000',
    },
    {
      productId: id(102),
      name: 'Gula pasir',
      unit: 'kg',
      opening: '4.000',
      received: '0.000',
      sold: '4.000',
      damaged: '0.000',
      adjustment: '0.000',
      closing: '0.000',
    },
    {
      productId: id(103),
      name: 'Minyak goreng',
      unit: 'liter',
      opening: '5.000',
      received: '0.000',
      sold: '7.000',
      damaged: '0.000',
      adjustment: '0.000',
      closing: '-2.000',
    },
  ],
});

test('shows stock report figures, negative stock badge, search, period filter, and passes 360px + a11y checks', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({
    [`GET ${storePath('/stock/report')}`]: () => REPORT,
  }));

  await page.goto('/pedagang/laporan-stok');
  await expect(page.getByRole('heading', { name: 'Laporan keluar masuk barang' })).toBeVisible();
  await expect(page.getByText('Produk bergerak')).toBeVisible();
  await expect(page.getByText('Beras pandan wangi').locator('visible=true')).toBeVisible();
  await expect(page.getByText('18,5 kg')).toBeVisible();
  await expect(page.getByText('15 kg')).toBeVisible();
  await expect(page.getByText('Minyak goreng').locator('visible=true')).toBeVisible();
  await expect(page.getByText('-2 liter')).toBeVisible();
  await expect(page.getByText('Minus', { exact: true }).locator('visible=true')).toBeVisible();

  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);

  await page.getByLabel('Cari nama produk').fill('Minyak');
  await expect(page.getByText('Minyak goreng').locator('visible=true')).toBeVisible();
  await expect(page.getByText('Beras pandan wangi').locator('visible=true')).toHaveCount(0);
  await page.getByLabel('Cari nama produk').fill('');
  await expect(page.getByText('Beras pandan wangi').locator('visible=true')).toBeVisible();

  const prev = new Date();
  prev.setDate(1);
  prev.setMonth(prev.getMonth() - 1);
  const prevMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
  await page.getByLabel('Filter bulan').fill(prevMonth);
  await expect.poll(() => calls.filter((c) => c.path.includes('/stock/report')).length).toBe(2);
});

test('shows retry on error and empty message when no product moved', async ({ page }) => {
  let fail = true;
  await mockApi(page, merchantRoutes({
    [`GET ${storePath('/stock/report')}`]: () => (
      fail
        ? { status: 500, body: { error: { code: 'galat', message: 'Gagal memuat laporan' } } }
        : { from: '2026-12-01', to: '2026-12-13', items: [] }
    ),
  }));

  await page.goto('/pedagang/laporan-stok');
  await expect(page.getByRole('button', { name: /Coba lagi/ })).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: /Coba lagi/ }).click();
  await expect(page.getByText('Belum ada barang yang bergerak pada periode ini')).toBeVisible();
});

test('Pemula sees UpgradeHint without calling the API; employee without permission sees access message', async ({ page }) => {
  const pemulaCalls = await mockApi(page, merchantRoutes({
    'GET /v1/me': () => me({ plan: 'pemula' }),
  }));
  await page.goto('/pedagang/laporan-stok');
  await expect(page.getByText('Laporan keluar masuk barang ada di paket Pedagang')).toBeVisible();
  expect(pemulaCalls.filter((c) => c.path.includes('/stock/report'))).toHaveLength(0);

  const staffPage = await page.context().newPage();
  const staffCalls = await mockApi(staffPage, merchantRoutes({
    'GET /v1/me': () => staff(['pesanan.lihat']),
  }));
  await staffPage.goto('/pedagang/laporan-stok');
  await expect(staffPage.getByText('Akses laporan dibatasi')).toBeVisible();
  expect(staffCalls.filter((c) => c.path.includes('/stock/report'))).toHaveLength(0);
});

test('Juragan sees Unduh Excel and Cetak buttons, calls /stock/export with from & to, and passes 360px + a11y checks', async ({ page }) => {
  let exportUrl = '';
  await mockApi(page, merchantRoutes({
    'GET /v1/me': () => me({ plan: 'juragan' }),
    [`GET ${storePath('/stock/report')}`]: () => REPORT,
    [`GET ${storePath('/stock/export')}`]: (request) => {
      exportUrl = request.url();
      return { status: 200, body: 'PK-mock-xlsx' };
    },
  }));

  await page.goto('/pedagang/laporan-stok');
  const downloadBtn = page.getByRole('button', { name: 'Unduh Excel' });
  const printBtn = page.getByRole('button', { name: 'Cetak' });
  await expect(downloadBtn).toBeVisible();
  await expect(printBtn).toBeVisible();

  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);

  await downloadBtn.click();
  await expect.poll(() => exportUrl).toContain(`/api${storePath('/stock/export')}`);
  const parsed = new URL(exportUrl);
  expect(parsed.searchParams.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(parsed.searchParams.get('to')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('Pedagang sees UpgradeHint without Unduh Excel or Cetak buttons, and passes 360px + a11y checks', async ({ page }) => {
  await mockApi(page, merchantRoutes({
    [`GET ${storePath('/stock/report')}`]: () => REPORT,
  }));

  await page.goto('/pedagang/laporan-stok');
  await expect(page.getByText('Simpan laporan ini sebagai berkas Excel atau cetak.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unduh Excel' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cetak' })).toHaveCount(0);

  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
});

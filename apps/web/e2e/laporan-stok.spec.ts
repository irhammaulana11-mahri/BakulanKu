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
  await expect(page.getByText('Beras pandan wangi')).toBeVisible();
  await expect(page.getByText('18,5 kg')).toBeVisible();
  await expect(page.getByText('15 kg')).toBeVisible();
  await expect(page.getByText('Minyak goreng')).toBeVisible();
  await expect(page.getByText('-2 liter')).toBeVisible();
  await expect(page.getByText('Minus', { exact: true })).toBeVisible();

  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);

  await page.getByLabel('Cari nama produk').fill('Minyak');
  await expect(page.getByText('Minyak goreng')).toBeVisible();
  await expect(page.getByText('Beras pandan wangi')).toHaveCount(0);
  await page.getByLabel('Cari nama produk').fill('');
  await expect(page.getByText('Beras pandan wangi')).toBeVisible();

  await page.getByRole('tab', { name: 'Bulan lalu' }).click();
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

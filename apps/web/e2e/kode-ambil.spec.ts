/** T23: handing the goods over with the buyer's code. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import {
  checkA11y, fail, id, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath, type Routes,
} from './support/merchant';

const waiting = apiSchema.merchantOrder.parse({
  id: id(801), number: '12', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 }, status: 'siap_diambil', storeName: 'Lapak Bu Sri', buyerName: 'Bu Narti',
  buyerPhone: '+6281200000001', source: 'web', paymentMethod: 'bayar_saat_ambil', pickupAt: null, itemPieceCount: null, note: null,
  estimatedTotal: 36000, finalTotal: 39000, pickupCode: null, proofs: [], canAcceptDirectly: false, history: [],
  createdAt: '2026-12-07T01:00:00.000Z',
  items: [{
    id: id(701), productId: id(101), unitId: id(501), productName: 'Cabai rawit', unit: 'kg', requestedQuantity: '0.5',
    finalQuantity: '0.65', unitPrice: 60000, estimatedSubtotal: 30000, finalSubtotal: 39000, status: 'tersedia',
    allowSubstitute: false, replacesItemId: null, approval: null, unitContent: '1', acceptBlocker: null, availableStock: null,
  }],
});
// An order has its own `status`, so it is wrapped to keep the mock from reading it as the HTTP status.
const done = { body: { ...waiting, status: 'selesai' } };

function routes(overrides: Routes = {}): Routes {
  return merchantRoutes({
    [`GET ${storePath('/orders')}`]: (request) => ({
      items: new URL(request.url()).searchParams.get('status') === 'siap_diambil' ? [waiting] : [], nextCursor: null,
    }),
    [`GET ${storePath(`/orders/${waiting.id}`)}`]: () => ({ body: waiting }),
    [`POST ${storePath('/pickups')}`]: () => done,
    ...overrides,
  });
}
const posts = (calls: Awaited<ReturnType<typeof mockApi>>) => calls.filter((c) => c.method === 'POST');

test('hands over with the code and how the buyer paid', async ({ page }) => {
  const calls = await mockApi(page, routes());
  await page.goto('/pedagang/pesanan');
  await page.getByRole('link', { name: 'Kode ambil' }).click();

  const submit = page.getByRole('button', { name: 'Sudah dibayar, serahkan' });
  const codeInput = page.getByLabel('Kode ambil (4 angka)');
  await expect(page.getByRole('listitem').filter({ hasText: 'Bu Narti' })).toContainText('Rp39.000');
  await codeInput.fill('4821');
  // Money goes into the books, so the way it was paid is never assumed.
  await expect(submit).toBeDisabled();
  await page.getByRole('radio', { name: 'Tunai' }).check();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/kode-ambil-360.png`, fullPage: true });
  await submit.click();

  const verification = page.getByRole('region', { name: 'Verifikasi kode ambil' });
  await expect(verification.getByText(/selesai & lunas/)).toBeVisible();
  await expect(verification).toContainText('Bu Narti');
  await expect(verification).toContainText('Rp39.000');
  expect(posts(calls).map((c) => c.body)).toEqual([{ code: '4821', paymentChannel: 'tunai' }]);

  await page.getByRole('button', { name: 'Kode berikutnya' }).click();
  await expect(codeInput).toHaveValue('');
  await expect(page.getByRole('radio', { name: 'Tunai' })).not.toBeChecked();
});

test('opens from the order, naming who and how much', async ({ page }) => {
  await mockApi(page, routes());
  await page.goto(`/pedagang/pesanan/${waiting.id}`);
  await page.getByRole('link', { name: 'Serahkan' }).first().click();
  const verification = page.getByRole('region', { name: 'Verifikasi kode ambil' });
  await expect(verification).toContainText('Bu Narti');
  await expect(verification).toContainText('Rp39.000');
});

test('warns when the code belonged to another order than the one opened', async ({ page }) => {
  await mockApi(page, routes({
    [`POST ${storePath('/pickups')}`]: () => ({ body: { ...done.body, id: id(802), buyerName: 'Warung Bu Yati' } }),
  }));
  await page.goto(`/pedagang/pesanan/ambil?pesanan=${waiting.id}`);
  await page.getByLabel('Kode ambil (4 angka)').fill('1937');
  await page.getByRole('radio', { name: 'QRIS di lapak' }).check();
  await page.getByRole('button', { name: 'Sudah dibayar, serahkan' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Kode itu milik pesanan Warung Bu Yati' })).toBeVisible();
});

for (const [name, status, code, message] of [
  ['a wrong code', 404, 'kode_salah', 'Kode ambil tidak cocok. Cek lagi kode di HP pembeli.'],
  ['a locked code entry', 429, 'kode_terkunci', 'Sudah 5 kali kode salah. Tunggu 15 menit, lalu cek lagi kode di HP pembeli.'],
] as const) {
  test(`shows the server's words for ${name} and keeps the code`, async ({ page }) => {
    await mockApi(page, routes({ [`POST ${storePath('/pickups')}`]: () => fail(status, code, message) }));
    await page.goto('/pedagang/pesanan/ambil');
    await page.getByLabel('Kode ambil (4 angka)').fill('0000');
    await page.getByRole('radio', { name: 'Tunai' }).check();
    await page.getByRole('button', { name: 'Sudah dibayar, serahkan' }).click();
    await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
    await expect(page.getByLabel('Kode ambil (4 angka)')).toHaveValue('0000');
  });
}

test('is not offered to staff who may not process orders', async ({ page }) => {
  await mockApi(page, routes({ 'GET /v1/me': () => staff(['pesanan.lihat']) }));
  await page.goto('/pedagang/pesanan');
  await expect(page.getByRole('tab', { name: /^Baru/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kode ambil' })).toHaveCount(0);
  await page.goto('/pedagang/pesanan/ambil');
  await expect(page.getByText('Anda tidak punya izin')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sudah dibayar, serahkan' })).toHaveCount(0);
});

test('says so when the waiting list cannot be loaded, and still takes the code', async ({ page }) => {
  let works = false;
  await mockApi(page, routes({
    [`GET ${storePath('/orders')}`]: () => (works
      ? { items: [waiting], nextCursor: null } : fail(503, 'server_bermasalah', 'Server sedang bermasalah.')),
  }));
  await page.goto('/pedagang/pesanan/ambil');
  await expect(page.getByRole('alert').filter({ hasText: 'Daftar yang menunggu belum bisa dimuat' })).toBeVisible();
  await expect(page.getByLabel('Kode ambil (4 angka)')).toBeEnabled();
  works = true;
  await page.getByRole('button', { name: 'Muat daftar lagi' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Bu Narti' })).toBeVisible();
});

/** Kulakan: a list, a form that records goods with their cost, a detail and the owner's cancel. Pemula sees what the plan gives. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, id, me, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath, type Routes } from './support/merchant';

const ITEM = { productId: id(104), productName: 'Kopi sachet', unit: 'pcs', quantity: '24', cost: 48_000 };
const DETAIL = apiSchema.purchase.parse({
  id: id(900), date: '2026-12-09', total: 48_000, note: 'Pasar subuh', supplier: { id: id(800), name: 'Pak Haji' },
  items: [ITEM], voidedAt: null, createdAt: '2026-12-09T05:00:00.000Z',
});
const SUMMARY = { id: DETAIL.id, date: DETAIL.date, total: 48_000, supplierName: 'Pak Haji', itemCount: 1, voidedAt: null };
const ownerRoutes = (overrides: Routes = {}) => merchantRoutes({
  [`GET ${storePath('/purchases')}`]: () => ({ items: [SUMMARY], nextCursor: null }),
  [`GET ${storePath('/suppliers')}`]: () => ({ items: [{ id: id(800), name: 'Pak Haji', phone: null, note: null, isActive: true }], nextCursor: null }),
  [`GET ${storePath(`/purchases/${DETAIL.id}`)}`]: () => DETAIL,
  ...overrides,
});

test('the list shows each purchase, and a tap opens its lines', async ({ page }) => {
  await mockApi(page, ownerRoutes());
  await page.goto('/pedagang/kulakan');
  await expect(page.getByRole('heading', { name: 'Kulakan' })).toBeVisible();
  await expect(page.getByText(/1 barang · Pak Haji/)).toBeVisible();
  await page.getByRole('button', { name: /^Rp\s?48\.000/ }).click();
  await expect(page.getByRole('dialog').getByText('Kopi sachet')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Pasar subuh')).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}/kulakan.png` });
});

test('recording a purchase sends the lines with the total cost and a key, and refreshes the list', async ({ page }) => {
  let sent: { body: unknown; key: string | undefined } | null = null;
  const calls = await mockApi(page, ownerRoutes({
    [`POST ${storePath('/purchases')}`]: (request: import('@playwright/test').Request) => {
      sent = { body: request.postDataJSON(), key: request.headers()['idempotency-key'] };
      return { status: 201, body: DETAIL };
    },
  }));
  await page.goto('/pedagang/kulakan');
  await page.getByRole('link', { name: 'Catat kulakan' }).click();
  await page.getByLabel('Barang', { exact: true }).click();
  await page.getByRole('option', { name: /Sabun Lifebuoy/ }).click();
  await page.getByLabel('Dibeli per').click();
  await page.getByRole('option', { name: /lusin/ }).click();
  await page.getByLabel(/Jumlah dibeli/).fill('2');
  await page.getByLabel('Total harga beli').fill('150000');
  await page.getByLabel('Pemasok (opsional)').click();
  await page.getByRole('option', { name: /Pak Haji/ }).click();
  await page.getByRole('button', { name: /Simpan kulakan/ }).click();
  await expect.poll(() => sent).not.toBeNull();
  expect(sent!.body).toMatchObject({ supplierId: id(800), items: [{ productId: id(103), unitId: id(602), quantity: '2', totalCost: 150_000 }] });
  expect(sent!.key).toBeTruthy();
  await expect.poll(() => calls.filter((c) => c.method === 'GET' && c.path.endsWith('/purchases')).length).toBeGreaterThan(1);
});

test('a form with mistakes says what to fix and sends nothing', async ({ page }) => {
  const calls = await mockApi(page, ownerRoutes());
  await page.goto('/pedagang/kulakan');
  await page.getByRole('link', { name: 'Catat kulakan' }).click();
  await page.getByRole('button', { name: /Simpan kulakan/ }).click();
  await expect(page.getByText('Pilih barang.')).toBeVisible();
  await expect(page.getByText('Isi total harga beli.')).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
});

test('the owner cancels with a reason; a refusal is shown and the sheet stays', async ({ page }) => {
  let body: unknown;
  await mockApi(page, ownerRoutes({
    [`POST ${storePath(`/purchases/${DETAIL.id}/void`)}`]: (request: import('@playwright/test').Request) => {
      body = request.postDataJSON();
      return { status: 409, body: { error: { code: 'stok_sudah_terpakai', message: 'Sebagian barang dari kulakan ini sudah terjual atau berkurang. Koreksi lewat stok opname.' } } };
    },
  }));
  await page.goto('/pedagang/kulakan');
  await page.getByRole('button', { name: /^Rp\s?48\.000/ }).click();
  await page.getByRole('button', { name: 'Batalkan kulakan' }).click();
  await page.getByLabel('Alasan pembatalan').fill('Barang tidak jadi dikirim');
  await page.getByRole('button', { name: 'Ya, batalkan kulakan' }).click();
  await expect(page.getByText(/sudah terjual atau berkurang/)).toBeVisible();
  expect(body).toEqual({ reason: 'Barang tidak jadi dikirim' });
});

test('an employee with the grant records but cannot cancel; without it sees no access; Pemula has the screen too', async ({ page }) => {
  await mockApi(page, ownerRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'kulakan.catat']) }));
  await page.goto('/pedagang/kulakan');
  await page.getByRole('button', { name: /^Rp\s?48\.000/ }).click();
  await expect(page.getByRole('dialog').getByText('Kopi sachet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Batalkan kulakan' })).toHaveCount(0);

  const other = await page.context().newPage();
  await mockApi(other, ownerRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat']) }));
  await other.goto('/pedagang/kulakan');
  await expect(other.getByText('Akses kulakan dibatasi')).toBeVisible();

  const free = await page.context().newPage();
  const calls = await mockApi(free, ownerRoutes({ 'GET /v1/me': () => me({ plan: 'pemula' }) }));
  await free.goto('/pedagang/kulakan');
  await expect.poll(() => calls.filter((c) => c.path.endsWith('/purchases')).length).toBeGreaterThan(0);
  await expect(free.getByText('Fitur ini ada di paket Pedagang')).toHaveCount(0);
});

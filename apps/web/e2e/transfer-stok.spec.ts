/** RSP-2: stock of all stalls and moving stock between them (Juragan owner only), with the mock API. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, id, me, merchantRoutes, mockApi, scrollWidth, smallTargets, storePath } from './support/merchant';

const MAIN = id(900);
const BRANCH = id(901);
const owner = () => {
  const base = me();
  return me({ plan: 'juragan', permissions: [...base.stores[0]!.permissions, 'lapak.kelola'] });
};
const good = (n: number, name: string, over: Record<string, unknown> = {}) => ({
  productId: id(950 + n), name, unit: 'kg', kind: 'timbang', categoryName: null, onHand: '10', minimum: null, level: 'ada', ...over,
});
const STOCK = apiSchema.stallStock.parse({
  stalls: [
    { storeId: MAIN, name: 'Warung Utama', isMain: true, truncated: false, items: [good(1, 'Gula'), good(2, 'Beras', { onHand: '0', level: 'habis' })] },
    { storeId: BRANCH, name: 'Warung Cabang', isMain: false, truncated: false, items: [good(3, 'Gula', { onHand: '2' })] },
  ],
});
const TRANSFER = apiSchema.stockTransfer.parse({
  id: id(980), number: 1, fromStoreId: MAIN, fromStoreName: 'Warung Utama', toStoreId: BRANCH, toStoreName: 'Warung Cabang', note: null,
  status: 'selesai', createdAt: '2026-12-25T02:00:00.000Z', createdByName: 'Sri', cancelledAt: null, cancelReason: null,
  items: [{ fromProductId: id(951), toProductId: id(953), name: 'Gula', toName: 'Gula', unit: 'kg', quantity: '4', costValue: 20_000 }],
});
const routes = (extra: Record<string, () => unknown> = {}) => merchantRoutes({
  'GET /v1/me': () => owner(),
  [`GET ${storePath('/stalls/stock')}`]: () => STOCK,
  [`GET ${storePath('/stalls/transfers')}`]: () => ({ items: [TRANSFER] }),
  ...extra,
});

test('shows each stall\'s stock with a badge for what is out, and the history of transfers', async ({ page }) => {
  await mockApi(page, routes());
  await page.goto('/pedagang/transfer-stok');
  await expect(page.getByRole('region', { name: 'Stok Warung Utama' })).toContainText('Gula');
  await expect(page.getByRole('region', { name: 'Stok Warung Utama' })).toContainText('Habis');
  await expect(page.getByRole('region', { name: 'Stok Warung Cabang' })).toContainText('2 kg');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
  await page.getByRole('button', { name: 'Transfer', exact: true }).click();
  await expect(page.getByText('#1 · Warung Utama → Warung Cabang')).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
});

test('a transfer is built from the stalls\' goods, the same good is found by name and unit, and one idempotent request is sent', async ({ page }) => {
  const calls = await mockApi(page, routes({ [`POST ${storePath('/stalls/transfers')}`]: () => ({ status: 201, body: TRANSFER }) }));
  await page.goto('/pedagang/transfer-stok');
  await page.getByRole('button', { name: 'Pindahkan stok' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Barang 1').selectOption({ label: 'Gula (10 kg)' });
  await expect(dialog.getByLabel('Barang yang sama di lapak tujuan')).toHaveValue(id(953));
  await dialog.getByLabel(/^Jumlah/).fill('20');
  await dialog.getByRole('button', { name: 'Pindahkan', exact: true }).click();
  await expect(dialog.getByText(/hanya 10 kg/)).toBeVisible();
  await dialog.getByLabel(/^Jumlah/).fill('4');
  await dialog.getByRole('button', { name: 'Pindahkan', exact: true }).click();
  await expect(dialog).toBeHidden();
  const post = calls.find((c) => c.method === 'POST' && c.path.endsWith('/stalls/transfers'))!;
  expect(post.body).toEqual({ fromStoreId: MAIN, toStoreId: BRANCH, items: [{ fromProductId: id(951), toProductId: id(953), quantity: '4' }] });
  expect(post.headers['idempotency-key']).toBeTruthy();
});

test('a good missing in the destination is copied there with a category, then used', async ({ page }) => {
  const calls = await mockApi(page, routes({
    [`GET /v1/merchant/stores/${BRANCH}/categories`]: () => ({ items: [{ id: id(990), name: 'Sembako', sortOrder: 1, isTobacco: false }] }),
    [`POST ${storePath('/stalls/product-copy')}`]: () => ({ status: 201, body: { productId: id(953), name: 'Beras' } }),
  }));
  await page.goto('/pedagang/transfer-stok');
  await page.getByRole('button', { name: 'Pindahkan stok' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Barang 1').selectOption({ label: 'Beras (0 kg)' });
  await dialog.getByRole('button', { name: 'Salin ke lapak tujuan' }).click();
  await dialog.getByLabel('Kategori di lapak tujuan').selectOption({ label: 'Sembako' });
  await dialog.getByRole('button', { name: 'Salin', exact: true }).click();
  await expect(dialog.getByLabel('Kategori di lapak tujuan')).toBeHidden();
  expect(calls.find((c) => c.path.endsWith('/product-copy'))!.body).toEqual({ fromStoreId: MAIN, productId: id(952), toStoreId: BRANCH, categoryId: id(990) });
});

test('cancelling a transfer asks for a reason', async ({ page }) => {
  const calls = await mockApi(page, routes({
    [`POST ${storePath(`/stalls/transfers/${id(980)}/void`)}`]: () => ({ body: { ...TRANSFER, status: 'dibatalkan', cancelReason: 'Salah kirim', cancelledAt: '2026-12-25T03:00:00.000Z' } }),
  }));
  await page.goto('/pedagang/transfer-stok');
  await page.getByRole('button', { name: 'Transfer', exact: true }).click();
  await page.getByRole('button', { name: 'Batalkan transfer' }).first().click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByRole('button', { name: 'Batalkan transfer' }).click();
  await expect(dialog.getByText(/Tulis alasan/)).toBeVisible();
  await dialog.getByLabel('Alasan').fill('Salah kirim');
  await dialog.getByRole('button', { name: 'Batalkan transfer' }).click();
  await expect(dialog).toBeHidden();
  expect(calls.find((c) => c.path.endsWith('/void'))!.body).toEqual({ reason: 'Salah kirim' });
});

test('is closed to anyone but a Juragan owner', async ({ page }) => {
  await mockApi(page, merchantRoutes());
  await page.goto('/pedagang/transfer-stok');
  await expect(page.getByText('Khusus pemilik paket Juragan')).toBeVisible();
});

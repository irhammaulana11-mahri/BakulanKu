import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { PRODUCT, SCREENSHOTS, checkA11y, fail, merchantRoutes, mockApi, products, scrollWidth, smallTargets, storePath } from './support/merchant';

const SALE_ID = '00000000-0000-4000-8000-000000000a01';
const sale = (body: { items: { productId: string; unitId: string; quantity: string }[] }, total: number) => ({
  status: 201,
  body: apiSchema.merchantOrder.parse({
    id: SALE_ID, number: '57', status: 'selesai', storeName: 'Lapak', buyerName: 'Pembeli di lapak', buyerPhone: '-', source: 'kasir',
    paymentMethod: 'bayar_saat_ambil', pickupAt: null, note: null, estimatedTotal: total, finalTotal: total, pickupCode: null,
    canAcceptDirectly: false, history: [], createdAt: '2026-12-12T03:00:00.000Z',
    items: body.items.map((item, index) => ({
      id: `00000000-0000-4000-8000-0000000000b${index}`, productId: item.productId, unitId: item.unitId, productName: 'x', unit: 'pcs',
      requestedQuantity: item.quantity, finalQuantity: item.quantity, unitPrice: 1, estimatedSubtotal: 1, finalSubtotal: 1, status: 'tersedia',
      allowSubstitute: false, replacesItemId: null, approval: null, unitContent: '1', acceptBlocker: null, availableStock: null,
    })),
  }),
});
const route = (handler: (request: import('@playwright/test').Request) => unknown) => ({ [`POST ${storePath('/pos-sales')}`]: handler });

test.describe('Kasir', () => {
  test('sells with a tap, takes cash, shows the change, and sends no price', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes(route((r) => sale(r.postDataJSON(), 1500))));
    await page.goto('/pedagang/kasir');
    await expect(page.getByRole('heading', { level: 1, name: 'Kasir' })).toBeVisible();
    await page.getByRole('button', { name: /Kopi sachet/ }).click();
    await expect(page.getByRole('button', { name: /1 jenis barang/ })).toContainText('Rp1.500');

    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/kasir-360.png`, fullPage: true });

    await page.getByRole('button', { name: /1 jenis barang/ }).click();
    await page.getByLabel('Uang dari pembeli').fill('5000');
    await expect(page.getByText('Kembalian Rp3.500')).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/kasir-bayar-360.png` });
    await page.getByRole('button', { name: /Selesai/ }).click();
    await expect(page.getByRole('heading', { name: 'Penjualan #57 selesai' })).toBeVisible();
    await expect(page.getByText('Kembalian Rp3.500')).toBeVisible();

    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.body).toEqual({ items: [{ productId: PRODUCT.kopi, unitId: expect.any(String), quantity: '1' }], paymentChannel: 'tunai' });
    expect(post.headers['idempotency-key']).toBeTruthy();

    await page.getByRole('button', { name: 'Penjualan baru' }).click();
    await expect(page.getByRole('button', { name: /jenis barang/ })).toHaveCount(0);
  });

  test('asks for the weight of goods sold by weight', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes(route((r) => sale(r.postDataJSON(), 30000))));
    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: /Cabai rawit/ }).click();
    await page.getByLabel(/Berat/).fill('0,5');
    await page.getByRole('button', { name: 'Tambah ke penjualan' }).click();
    await expect(page.getByRole('button', { name: /1 jenis barang/ })).toContainText('Rp30.000');
    await page.getByRole('button', { name: /1 jenis barang/ }).click();
    await page.getByRole('radio', { name: 'QRIS' }).check();
    await page.getByRole('button', { name: /Selesai/ }).click();
    await expect(page.getByRole('heading', { name: /selesai/ })).toBeVisible();
    expect((calls.find((c) => c.method === 'POST')!.body as { items: { quantity: string }[]; paymentChannel: string }))
      .toMatchObject({ items: [{ quantity: '0.5' }], paymentChannel: 'qris_di_lapak' });
  });

  test('keeps the sale and the same key when the server refuses, and says why in words', async ({ page }) => {
    let tries = 0;
    const calls = await mockApi(page, merchantRoutes(route((r) => {
      tries += 1;
      return tries === 1 ? fail(409, 'stok_kurang', 'Stok Sabun Lifebuoy tidak cukup untuk jumlah ini. Cek lagi stoknya.') : sale(r.postDataJSON(), 1500);
    })));
    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: /Kopi sachet/ }).click();
    await page.getByRole('button', { name: /1 jenis barang/ }).click();
    await page.getByRole('button', { name: /Selesai/ }).click();
    await expect(page.getByText('Stok Sabun Lifebuoy tidak cukup untuk jumlah ini. Cek lagi stoknya.')).toBeVisible();
    await page.getByRole('button', { name: /Selesai/ }).click();
    await expect(page.getByRole('heading', { name: /selesai/ })).toBeVisible();
    const keys = calls.filter((c) => c.method === 'POST').map((c) => c.headers['idempotency-key']);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  test('shows goods that cannot be sold as blocked, with the reason', async ({ page }) => {
    const empty = { ...products, items: products.items.map((p) => (p.id === PRODUCT.kopi ? { ...p, stock: '0' } : p)) };
    await mockApi(page, merchantRoutes({ [`GET ${storePath('/products')}`]: () => empty }));
    await page.goto('/pedagang/kasir');
    await expect(page.getByRole('button', { name: /Kopi sachet/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: /Kopi sachet/ })).toContainText('Stok habis');
    // Switched-off goods are not on the screen at all.
    await expect(page.getByRole('button', { name: /Tomat/ })).toHaveCount(0);
  });

  test('adds goods by a typed or scanned barcode, and says when there are none with that code', async ({ page }) => {
    const coded = { ...products, items: products.items.map((p) => (p.id === PRODUCT.kopi ? { ...p, barcode: '8999909000012' } : p)) };
    await mockApi(page, merchantRoutes({ [`GET ${storePath('/products')}`]: () => coded }));
    await page.goto('/pedagang/kasir');
    const search = page.getByLabel('Cari barang atau scan barcode');
    await search.fill('8999909000012');
    await search.press('Enter');
    await expect(page.getByRole('button', { name: /1 jenis barang/ })).toContainText('Rp1.500');
    await expect(search).toHaveValue('');
    await search.fill('1234567890123');
    await search.press('Enter');
    await expect(page.getByText('Tidak ada barang dengan barcode 1234567890123.')).toBeVisible();
    // Ordinary words with Enter are just a search.
    await search.fill('kopi');
    await search.press('Enter');
    await expect(page.getByText(/Tidak ada barang dengan barcode kopi/)).toHaveCount(0);
  });

  test('the owner can take the sale back from the receipt, with a reason; the server does the reversal', async ({ page }) => {
    let voidBody: unknown;
    const calls = await mockApi(page, merchantRoutes({
      ...route((r) => sale(r.postDataJSON(), 1500)),
      [`POST ${storePath(`/pos-sales/${SALE_ID}/void`)}`]: (r) => { voidBody = r.postDataJSON(); return { body: { ...sale({ items: [] }, 1500).body, status: 'dibatalkan' } }; },
    }));
    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: /Kopi sachet/ }).click();
    await page.getByRole('button', { name: /1 jenis barang/ }).click();
    await page.getByRole('button', { name: /Selesai/ }).click();
    await page.getByRole('button', { name: 'Batalkan penjualan ini' }).click();
    await page.getByLabel('Alasan pembatalan').fill('Pembeli batal');
    await page.getByRole('button', { name: 'Ya, batalkan' }).click();
    await expect(page.getByRole('heading', { name: 'Penjualan #57 dibatalkan' })).toBeVisible();
    expect(voidBody).toEqual({ reason: 'Pembeli batal' });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
    await expect(page.getByRole('button', { name: 'Batalkan penjualan ini' })).toHaveCount(0);
  });
});

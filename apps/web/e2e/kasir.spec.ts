import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { PRODUCT, SCREENSHOTS, checkA11y, fail, merchantRoutes, mockApi, products, scrollWidth, smallTargets, storePath } from './support/merchant';

const SALE_ID = '00000000-0000-4000-8000-000000000a01';
const sale = (body: { items: { productId: string; unitId: string; quantity: string }[] }, total: number) => ({
  status: 201,
  body: apiSchema.merchantOrder.parse({
    id: SALE_ID, number: '57', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 }, status: 'selesai', storeName: 'Lapak', buyerName: 'Pembeli di lapak', buyerPhone: '-', source: 'kasir',
    paymentMethod: 'bayar_saat_ambil', pickupAt: null, itemPieceCount: null, note: null, estimatedTotal: total, finalTotal: total, pickupCode: null, proofs: [],
    canAcceptDirectly: false, history: [], createdAt: new Date().toISOString(),
    items: body.items.map((item, index) => ({
      id: `00000000-0000-4000-8000-0000000000b${index}`, productId: item.productId, unitId: item.unitId, productName: 'x', unit: 'pcs',
      requestedQuantity: item.quantity, finalQuantity: item.quantity, unitPrice: 1, estimatedSubtotal: 1, finalSubtotal: 1, status: 'tersedia',
      allowSubstitute: false, replacesItemId: null, approval: null, unitContent: '1', acceptBlocker: null, availableStock: null,
    })),
  }),
});
const CUSTOMER = '00000000-0000-4000-8000-000000000c01';
const customers = apiSchema.customerList.parse({
  items: [{ id: CUSTOMER, name: 'Bu Ani', phone: null, creditLimit: 5000, remindersOn: true, isActive: true, balance: 2000 }], nextCursor: null,
});
const route = (handler: (request: import('@playwright/test').Request) => unknown) => ({ [`POST ${storePath('/pos-sales')}`]: handler });

test.describe('Kasir', () => {
  test('a product without a photo shows the same two-letter tile as in the product list', async ({ page }) => {
    await mockApi(page, merchantRoutes());
    await page.goto('/pedagang/kasir');
    await expect(page.getByRole('heading', { level: 1, name: 'Kasir' })).toBeVisible();
    await expect(page.getByText('KA', { exact: true }).first()).toBeVisible(); // Kangkung, one word
    await expect(page.getByText('CR', { exact: true }).first()).toBeVisible(); // Cabai rawit, two words
  });

  test('sells with a tap, takes cash, shows the change, and sends no price', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes(route((r) => sale(r.postDataJSON(), 1500))));
    await page.goto('/pedagang/kasir');
    await expect(page.getByRole('heading', { level: 1, name: 'Kasir' })).toBeVisible();
    await page.getByRole('button', { name: /Kopi sachet/ }).click();
    await expect(page.getByRole('button', { name: /1 jenis/ })).toContainText('Rp1.500');

    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/kasir-360.png`, fullPage: true });

    await page.getByRole('button', { name: /1 jenis/ }).click();
    await page.getByLabel('Uang dari pembeli').fill('5000');
    await expect(page.getByText('Kembalian Rp3.500')).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/kasir-bayar-360.png` });
    await page.getByRole('button', { name: /Selesai/ }).click();
    await expect(page.getByRole('heading', { name: 'Penjualan #57 selesai' })).toBeVisible();
    await expect(page.getByText('Kembalian Rp3.500').first()).toBeVisible();

    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.body).toEqual({ items: [{ productId: PRODUCT.kopi, unitId: expect.any(String), quantity: '1' }], paymentChannel: 'tunai' });
    expect(post.headers['idempotency-key']).toBeTruthy();

    await page.getByRole('button', { name: 'Penjualan baru' }).click();
    await expect(page.getByRole('button', { name: /jenis/ })).toHaveCount(0);
  });

  test('asks for the weight of goods sold by weight', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes(route((r) => sale(r.postDataJSON(), 30000))));
    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: /Cabai rawit/ }).click();
    for (let i = 0; i < 5; i += 1) {
      await page.getByRole('button', { name: 'Kurangi Cabai rawit' }).click();
    }
    await expect(page.getByRole('button', { name: /1 jenis/ })).toContainText('Rp30.000');
    await page.getByRole('button', { name: /1 jenis/ }).click();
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
    await page.getByRole('button', { name: /1 jenis/ }).click();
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
    await expect(page.getByRole('button', { name: /1 jenis/ })).toContainText('Rp1.500');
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
    await page.getByRole('button', { name: /1 jenis/ }).click();
    await page.getByRole('button', { name: /Selesai/ }).click();
    await page.getByRole('button', { name: 'Batalkan penjualan' }).click();
    await page.getByLabel('Alasan pembatalan').fill('Pembeli batal');
    await page.getByRole('button', { name: 'Ya, batalkan' }).click();
    await expect(page.getByRole('heading', { name: 'Penjualan #57 dibatalkan' })).toBeVisible();
    expect(voidBody).toEqual({ reason: 'Pembeli batal' });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
    await expect(page.getByRole('button', { name: 'Batalkan penjualan' })).toHaveCount(0);
  });

  test('puts a sale on a customer’s bon, names the customer in the body, and refuses over the limit before asking the server', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes({
      [`GET ${storePath('/customers')}`]: () => customers,
      ...route((r) => sale(r.postDataJSON(), 1500)),
    }));
    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: /Kopi sachet/ }).click();
    await page.getByRole('button', { name: /1 jenis/ }).click();
    await page.getByRole('radio', { name: 'Bon' }).check();
    await expect(page.getByRole('button', { name: /Selesai/ })).toBeDisabled();
    await page.getByLabel('Bon atas nama').click();
    await page.getByRole('option', { name: 'Bu Ani · utang Rp2.000' }).click();
    await expect(page.getByText('Batas bon Rp5.000.')).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.getByRole('button', { name: /Selesai/ }).click();
    await expect(page.getByText(/Dicatat sebagai bon Bu Ani/)).toBeVisible();
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ paymentChannel: 'bon', customerId: CUSTOMER });
  });

  test('a sale that would pass the customer’s limit cannot be sent', async ({ page }) => {
    await mockApi(page, merchantRoutes({ [`GET ${storePath('/customers')}`]: () => customers }));
    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: /Sabun Lifebuoy/ }).click();
    await page.getByRole('button', { name: /1 jenis/ }).click();
    await page.getByRole('radio', { name: 'Bon' }).check();
    await page.getByLabel('Bon atas nama').click();
    await page.getByRole('option', { name: 'Bu Ani · utang Rp2.000' }).click();
    await expect(page.getByText('Bon ini melewati batas bon pelanggan.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Selesai/ })).toBeDisabled();
  });

  test('shows the sales of the day, with a receipt link, and the owner takes one back', async ({ page }) => {
    const done = sale({ items: [{ productId: PRODUCT.kopi, unitId: '00000000-0000-4000-8000-000000000501', quantity: '1' }] }, 1500).body;
    let listed = apiSchema.posSaleList.parse({ date: '2026-12-12', total: 1500, items: [done] });
    let voidBody: unknown;
    await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-sales')}`]: () => listed,
      [`POST ${storePath(`/pos-sales/${SALE_ID}/void`)}`]: (r) => {
        voidBody = r.postDataJSON();
        listed = { ...listed, total: 0, items: [{ ...done, status: 'dibatalkan' }] };
        return { body: listed.items[0] };
      },
    }));
    await page.goto('/pedagang/kasir/riwayat');
    await expect(page.getByRole('heading', { level: 1, name: 'Penjualan kasir' })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: '#57' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lihat dan cetak struk #57' })).toBeVisible();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.getByRole('button', { name: 'Batalkan transaksi #57' }).click();
    await page.getByLabel('Alasan pembatalan').fill('Salah catat');
    await page.getByRole('button', { name: 'Ya, batalkan' }).click();
    await expect(page.getByText('Penjualan #57 dibatalkan.')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: '#57' }).getByText('Dibatalkan', { exact: true })).toBeVisible();
    expect(voidBody).toEqual({ reason: 'Salah catat' });
  });

  test('hides the void button after the void window and shows the cash book note instead', async ({ page }) => {
    const item = [{ productId: PRODUCT.kopi, unitId: '00000000-0000-4000-8000-000000000501', quantity: '1' }];
    const recent = {
      ...sale({ items: item }, 1500).body,
      createdAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    };
    const old = {
      ...sale({ items: item }, 2000).body,
      id: '00000000-0000-4000-8000-000000000a02',
      number: '56',
      createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    };
    const listed = apiSchema.posSaleList.parse({ date: '2026-12-12', total: 3500, items: [recent, old] });
    await mockApi(page, merchantRoutes({ [`GET ${storePath('/pos-sales')}`]: () => listed }));

    await page.goto('/pedagang/kasir/riwayat');
    const recentCard = page.getByRole('listitem').filter({ hasText: '#57' });
    const oldCard = page.getByRole('listitem').filter({ hasText: '#56' });

    await expect(recentCard.getByRole('button', { name: 'Batalkan transaksi #57' })).toBeEnabled();
    await expect(oldCard.getByRole('button', { name: 'Batalkan transaksi #56' })).toBeDisabled();
    await expect(oldCard.getByRole('button', { name: 'Batalkan transaksi #56' })).toHaveAttribute('title', /Batas pembatalan/);

    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
  });

  test('prints a receipt page with the lines and the total, and nothing about a buyer', async ({ page }) => {
    const done = sale({ items: [{ productId: PRODUCT.kopi, unitId: '00000000-0000-4000-8000-000000000501', quantity: '2' }] }, 3000).body;
    await mockApi(page, merchantRoutes({ [`GET ${storePath(`/orders/${SALE_ID}`)}`]: () => ({ body: done }) }));
    await page.goto(`/pedagang/kasir/struk/${SALE_ID}`);
    const receipt = page.getByRole('article', { name: 'Struk penjualan 57' });
    await expect(receipt).toContainText('Penjualan #57');
    await expect(receipt).toContainText('Total');
    await expect(receipt).toContainText('Rp3.000');
    await expect(receipt).not.toContainText('Pembeli di lapak');
    await expect(page.getByRole('button', { name: 'Cetak struk' })).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('button', { name: 'Cetak struk' })).toBeHidden();
    await expect(receipt).toBeVisible();
  });

  test('offers no WhatsApp chat on a sale made at the stall', async ({ page }) => {
    const done = sale({ items: [{ productId: PRODUCT.kopi, unitId: '00000000-0000-4000-8000-000000000501', quantity: '1' }] }, 1500).body;
    await mockApi(page, merchantRoutes({ [`GET ${storePath(`/orders/${SALE_ID}`)}`]: () => ({ body: done }) }));
    await page.goto(`/pedagang/pesanan/${SALE_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Pembeli di lapak' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Chat WhatsApp/ })).toHaveCount(0);
  });
});

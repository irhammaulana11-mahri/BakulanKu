import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { PRODUCT, SCREENSHOTS, checkA11y, fail, merchantRoutes, mockApi, scrollWidth, smallTargets, storePath } from './support/merchant';

const BILL_ID = '00000000-0000-4000-8000-000000000b01';
const ITEM_1_ID = '00000000-0000-4000-8000-000000000b11';
const ITEM_2_ID = '00000000-0000-4000-8000-000000000b12';

function makeBill(overrides: Partial<ReturnType<typeof apiSchema.merchantOrder.parse>> = {}) {
  return apiSchema.merchantOrder.parse({
    id: BILL_ID,
    number: '88',
    code: 'BK-OPEN88',
    status: 'bill_terbuka',
    storeName: 'Lapak Bu Sri',
    buyerName: 'Meja 2',
    phoneConfirmed: true,
    storeSlug: 'sayur-bu-sri',
    parent: null,
    addOns: [],
    canAddOn: false,
    source: 'kasir',
    paymentMethod: 'bayar_saat_ambil',
    pickupAt: null,
    itemPieceCount: null,
    note: null,
    estimatedTotal: 1500,
    finalTotal: 1500,
    pickupCode: null,
    proofs: [],
    items: [
      {
        id: ITEM_1_ID,
        productId: PRODUCT.kopi,
        unitId: '00000000-0000-4000-8000-000000000504',
        productName: 'Kopi sachet',
        unit: 'sachet',
        requestedQuantity: '1',
        finalQuantity: '1',
        unitPrice: 1500,
        estimatedSubtotal: 1500,
        finalSubtotal: 1500,
        status: 'tersedia',
        allowSubstitute: false,
        replacesItemId: null,
        approval: null,
        unitContent: '1',
        acceptBlocker: null,
        availableStock: '39',
      },
    ],
    history: [{ status: 'bill_terbuka', at: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    review: null,
    delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
    buyerPhone: '-',
    canAcceptDirectly: false,
    ...overrides,
  });
}

test.describe('Kasir Open Bill', () => {
  test('opens a bill, adds items, pays cash, and shows buyerName on receipt at 360px', async ({ page }) => {
    let currentBills: ReturnType<typeof makeBill>[] = [];
    let paidOrder: ReturnType<typeof makeBill> | null = null;

    const calls = await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => apiSchema.posBillList.parse({ items: currentBills, max: 5 }),
      [`POST ${storePath('/pos-bills')}`]: (r) => {
        const body = r.postDataJSON() as { buyerName: string };
        const created = makeBill({ buyerName: body.buyerName, estimatedTotal: 1500, finalTotal: 1500 });
        currentBills = [created];
        return { status: 201, body: created };
      },
      [`POST ${storePath(`/pos-bills/${BILL_ID}/items`)}`]: () => {
        const updated = makeBill({
          estimatedTotal: 1500,
          finalTotal: 4500,
          items: [
            ...currentBills[0]!.items,
            {
              id: ITEM_2_ID,
              productId: PRODUCT.kangkung,
              unitId: '00000000-0000-4000-8000-000000000502',
              productName: 'Kangkung',
              unit: 'ikat',
              requestedQuantity: '1',
              finalQuantity: '1',
              unitPrice: 3000,
              estimatedSubtotal: 3000,
              finalSubtotal: 3000,
              status: 'tersedia',
              allowSubstitute: false,
              replacesItemId: null,
              approval: null,
              unitContent: '1',
              acceptBlocker: null,
              availableStock: null,
            },
          ],
        });
        currentBills = [updated];
        return { body: updated };
      },
      [`POST ${storePath(`/pos-bills/${BILL_ID}/pay`)}`]: () => {
        paidOrder = makeBill({
          status: 'selesai',
          estimatedTotal: 1500,
          finalTotal: 4500,
          items: currentBills[0]!.items,
          history: [
            { status: 'bill_terbuka', at: new Date().toISOString() },
            { status: 'selesai', at: new Date().toISOString() },
          ],
        });
        currentBills = [];
        return { body: paidOrder };
      },
      [`GET ${storePath(`/orders/${BILL_ID}`)}`]: () => ({ body: paidOrder }),
    }));

    await page.goto('/pedagang/kasir');
    await expect(page.getByRole('button', { name: 'Bill (0/5)' })).toBeVisible();
    await page.getByRole('button', { name: 'Bill (0/5)' }).click();

    const billSheet = page.locator('dialog[open]');
    await billSheet.getByLabel('Nama pemesan / meja').fill('Meja 2');
    await billSheet.locator('li', { hasText: 'Kopi sachet' }).getByRole('button', { name: 'Tambah' }).click();
    await billSheet.getByRole('button', { name: /Simpan bill/ }).click();

    // Uses finalTotal (Rp1.500) and shows the open bill in the switcher
    await expect(page.getByRole('button', { name: 'Bill (1/5)' })).toBeVisible();
    await page.getByLabel('Pilih transaksi atau bill aktif').first().selectOption(BILL_ID);
    await expect(page.getByRole('button', { name: /Meja 2/ })).toBeVisible();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/kasir-open-bill-list-360.png`, fullPage: true });

    // Open detail, add Kangkung -> finalTotal becomes Rp4.500 while estimatedTotal stays Rp1.500
    await page.getByRole('button', { name: /Meja 2/ }).click();
    await page.getByRole('button', { name: 'Tambah barang' }).click();
    await billSheet.locator('li', { hasText: 'Kangkung' }).getByRole('button', { name: 'Tambah' }).click();
    await billSheet.getByRole('button', { name: /Tambahkan ke bill/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Rp4.500');
    await dialog.getByRole('button', { name: /Bayar · Rp4\.500/ }).click();
    await dialog.getByLabel('Uang dari pembeli').fill('10000');
    await expect(dialog.getByText('Kembalian Rp5.500')).toBeVisible();
    const beforePayGets = calls.filter((c) => c.path === `GET ${storePath('/pos-bills')}`).length;
    const reloadAfterPay = page.waitForResponse(
      (res) => res.request().method() === 'GET' && res.url().includes('/pos-bills'),
    );
    await dialog.getByRole('button', { name: /Selesai bayar/ }).click();
    await reloadAfterPay;
    await expect.poll(() => calls.filter((c) => c.path === `GET ${storePath('/pos-bills')}`).length).toBeGreaterThan(beforePayGets);
    await page.waitForLoadState('networkidle');

    // Even after GET /pos-bills reloads and returns [] (without this paid bill), the receipt stays visible until closed.
    await expect(page.getByRole('heading', { name: 'Penjualan #88 selesai' })).toBeVisible();
    await expect(page.getByText('Kembalian Rp5.500').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tutup', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Tutup', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bill (0/5)' })).toBeVisible();

    const openCall = calls.find((c) => c.path === `POST ${storePath('/pos-bills')}`)!;
    const addCall = calls.find((c) => c.path === `POST ${storePath(`/pos-bills/${BILL_ID}/items`)}`)!;
    const payCall = calls.find((c) => c.path === `POST ${storePath(`/pos-bills/${BILL_ID}/pay`)}`)!;
    expect(openCall.headers['idempotency-key']).toBeTruthy();
    expect(addCall.headers['idempotency-key']).toBeTruthy();
    expect(payCall.headers['idempotency-key']).toBeTruthy();

    // Receipt page displays buyerName
    await page.goto(`/pedagang/kasir/struk/${BILL_ID}`);
    const receipt = page.getByRole('article', { name: 'Struk penjualan 88' });
    await expect(receipt).toContainText('Pemesan: Meja 2');
    await expect(receipt).toContainText('Rp4.500');
  });

  test('disables "Bill baru" at max capacity 5 and marks bills from yesterday', async ({ page }) => {
    const yesterday = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();
    const fiveBills = Array.from({ length: 5 }, (_, idx) =>
      makeBill({
        id: `00000000-0000-4000-8000-000000000b0${idx + 1}`,
        number: String(90 + idx),
        buyerName: `Pemesan ${idx + 1}`,
        createdAt: idx === 0 ? yesterday : new Date().toISOString(),
        finalTotal: 3000,
      }),
    );

    await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => apiSchema.posBillList.parse({ items: fiveBills, max: 5 }),
    }));

    await page.goto('/pedagang/kasir');
    const newBillBtn = page.getByRole('button', { name: 'Bill (5/5)' });
    await expect(newBillBtn).toBeDisabled();
    await expect(newBillBtn).toHaveAttribute('title', 'Maksimal 5 bill terbuka');
    // The reason is written on screen too: a tooltip does not show on a touch screen.
    await expect(page.getByText('Bill terbuka sudah 5. Bayar atau batalkan salah satu dulu.').locator('visible=true').first()).toBeVisible();
    await page.getByLabel('Pilih transaksi atau bill aktif').first().selectOption('00000000-0000-4000-8000-000000000b01');
    await page.getByRole('button', { name: /Pemesan 1/ }).click();
    await expect(page.getByRole('dialog').getByText('Dari kemarin', { exact: true })).toBeVisible();
  });

  test('cancels a single line with confirmation and cancels the entire bill with reason', async ({ page }) => {
    const initialBill = makeBill({
      estimatedTotal: 4500,
      finalTotal: 4500,
      items: [
        makeBill().items[0]!,
        {
          id: ITEM_2_ID,
          productId: PRODUCT.kangkung,
          unitId: '00000000-0000-4000-8000-000000000502',
          productName: 'Kangkung',
          unit: 'ikat',
          requestedQuantity: '1',
          finalQuantity: '1',
          unitPrice: 3000,
          estimatedSubtotal: 3000,
          finalSubtotal: 3000,
          status: 'tersedia',
          allowSubstitute: false,
          replacesItemId: null,
          approval: null,
          unitContent: '1',
          acceptBlocker: null,
          availableStock: null,
        },
      ],
    });
    let currentBills = [initialBill];
    let cancelReason: unknown;

    await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => apiSchema.posBillList.parse({ items: currentBills, max: 5 }),
      [`POST ${storePath(`/pos-bills/${BILL_ID}/items/${ITEM_2_ID}/cancel`)}`]: () => {
        const updated = makeBill({
          estimatedTotal: 4500,
          finalTotal: 1500,
          items: [
            initialBill.items[0]!,
            { ...initialBill.items[1]!, status: 'dibatalkan', finalQuantity: '0', finalSubtotal: 0 },
          ],
        });
        currentBills = [updated];
        return { body: updated };
      },
      [`POST ${storePath(`/pos-bills/${BILL_ID}/cancel`)}`]: (r) => {
        cancelReason = r.postDataJSON();
        currentBills = [];
        return { body: makeBill({ status: 'dibatalkan' }) };
      },
    }));

    await page.goto('/pedagang/kasir');
    await page.getByLabel('Pilih transaksi atau bill aktif').first().selectOption(BILL_ID);
    await page.getByRole('button', { name: /Meja 2/ }).click();

    await page.getByRole('button', { name: 'Batalkan Kangkung' }).click();
    await expect(page.getByText('Batalkan baris ini?')).toBeVisible();
    await page.getByRole('button', { name: 'Ya, batalkan' }).click();

    await expect(page.getByRole('dialog').getByText('Dibatalkan', { exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('Rp1.500');

    await page.getByRole('button', { name: 'Batalkan bill' }).click();
    const cancelDialog = page.getByRole('dialog', { name: 'Batalkan bill Meja 2?' });
    await cancelDialog.getByLabel('Alasan pembatalan').fill('Pelanggan batal pesan');
    await cancelDialog.getByRole('button', { name: 'Ya, batalkan bill' }).click();

    await expect(page.getByText('Bill Meja 2 (#88) dibatalkan.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bill (0/5)' })).toBeVisible();
    expect(cancelReason).toEqual({ reason: 'Pelanggan batal pesan' });
  });

  test('shows reload guidance on kunci_dipakai when opening a bill', async ({ page }) => {
    await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => apiSchema.posBillList.parse({ items: [], max: 5 }),
      [`POST ${storePath('/pos-bills')}`]: () => fail(409, 'kunci_dipakai', 'Kunci sudah dipakai'),
    }));

    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: 'Bill (0/5)' }).click();
    const billSheet = page.locator('dialog[open]');
    await billSheet.getByLabel('Nama pemesan / meja').fill('Meja 3');
    await billSheet.locator('li', { hasText: 'Kopi sachet' }).getByRole('button', { name: 'Tambah' }).click();
    await billSheet.getByRole('button', { name: /Simpan bill/ }).click();

    await expect(page.getByText(/Muat ulang halaman/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Muat ulang daftar bill' })).toBeVisible();
  });

  test('keeps ordinary Kasir cart intact after entering and cancelling bill mode', async ({ page }) => {
    await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => apiSchema.posBillList.parse({ items: [], max: 5 }),
    }));

    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: /Kopi sachet/ }).click();
    await expect(page.getByRole('button', { name: /1 jenis/ })).toContainText('Rp1.500');

    await page.getByRole('button', { name: 'Bill (0/5)' }).click();
    const billSheet = page.locator('dialog[open]');
    await billSheet.locator('li', { hasText: 'Kangkung' }).getByRole('button', { name: 'Tambah' }).click();
    await billSheet.getByRole('button', { name: 'Batal' }).click();

    await expect(page.getByRole('button', { name: /1 jenis/ })).toContainText('Rp1.500');
  });

  test('reuses idempotency key on retry after failure and uses a new key after reload', async ({ page }) => {
    let openTries = 0;
    const calls = await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => apiSchema.posBillList.parse({ items: [], max: 5 }),
      [`POST ${storePath('/pos-bills')}`]: (r) => {
        openTries += 1;
        if (openTries === 1) return fail(500, 'server_bermasalah', 'Server sedang bermasalah.');
        if (openTries === 2) return fail(409, 'kunci_dipakai', 'Kunci sudah dipakai');
        const body = r.postDataJSON() as { buyerName: string };
        return { status: 201, body: makeBill({ buyerName: body.buyerName }) };
      },
    }));

    await page.goto('/pedagang/kasir');
    await page.getByRole('button', { name: 'Bill (0/5)' }).click();
    const billSheet = page.locator('dialog[open]');
    await billSheet.getByLabel('Nama pemesan / meja').fill('Meja 4');
    await billSheet.locator('li', { hasText: 'Kopi sachet' }).getByRole('button', { name: 'Tambah' }).click();

    // 1st attempt fails (500)
    await billSheet.getByRole('button', { name: /Simpan bill/ }).click();
    await expect(billSheet.getByText('Server sedang bermasalah.')).toBeVisible();

    // 2nd attempt (retry) must reuse the exact same idempotency-key; returns kunci_dipakai
    await billSheet.getByRole('button', { name: /Simpan bill/ }).click();
    await expect(billSheet.getByRole('button', { name: 'Muat ulang daftar bill' })).toBeVisible();

    // Clicking "Muat ulang daftar bill" resets the idempotency key so the 3rd attempt gets a fresh key
    await billSheet.getByRole('button', { name: 'Muat ulang daftar bill' }).click();
    await billSheet.getByRole('button', { name: /Simpan bill/ }).click();
    await expect(page.getByText('Bill Meja 4 (#88) dibuka.')).toBeVisible();

    const openCalls = calls.filter((c) => c.path === `POST ${storePath('/pos-bills')}`);
    expect(openCalls).toHaveLength(3);
    expect(openCalls[0]!.headers['idempotency-key']).toBeTruthy();
    expect(openCalls[1]!.headers['idempotency-key']).toBe(openCalls[0]!.headers['idempotency-key']);
    expect(openCalls[2]!.headers['idempotency-key']).not.toBe(openCalls[0]!.headers['idempotency-key']);
  });

  test('refreshes bill total via GET /pos-bills when entering pay step', async ({ page }) => {
    let getCount = 0;
    const calls = await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => {
        getCount += 1;
        return apiSchema.posBillList.parse({
          items: [makeBill({ finalTotal: getCount === 1 ? 1500 : 4500 })],
          max: 5,
        });
      },
    }));

    await page.goto('/pedagang/kasir');
    await page.getByLabel('Pilih transaksi atau bill aktif').first().selectOption(BILL_ID);
    await page.getByRole('button', { name: /Meja 2/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Rp1.500');
    await dialog.getByRole('button', { name: /Bayar · Rp1\.500/ }).click();

    await expect.poll(() => calls.filter((c) => c.path === `GET ${storePath('/pos-bills')}`).length).toBeGreaterThanOrEqual(2);
    await expect(dialog).toContainText('Rp4.500');
    await expect(dialog.getByRole('button', { name: /Selesai bayar · Rp4\.500/ })).toBeVisible();
  });

  test('computes change from server finalTotal and warns when server total changed', async ({ page }) => {
    await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => apiSchema.posBillList.parse({
        items: [makeBill({ estimatedTotal: 1500, finalTotal: 4500 })],
        max: 5,
      }),
      [`POST ${storePath(`/pos-bills/${BILL_ID}/pay`)}`]: () => ({
        body: makeBill({
          status: 'selesai',
          estimatedTotal: 1500,
          finalTotal: 6000,
          history: [
            { status: 'bill_terbuka', at: new Date().toISOString() },
            { status: 'selesai', at: new Date().toISOString() },
          ],
        }),
      }),
    }));

    await page.goto('/pedagang/kasir');
    await page.getByLabel('Pilih transaksi atau bill aktif').first().selectOption(BILL_ID);
    await page.getByRole('button', { name: /Meja 2/ }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Bayar · Rp4\.500/ }).click();
    await dialog.getByLabel('Uang dari pembeli').fill('10000');
    await dialog.getByRole('button', { name: /Selesai bayar · Rp4\.500/ }).click();

    await expect(dialog.getByRole('heading', { name: 'Penjualan #88 selesai' })).toBeVisible();
    await expect(dialog.getByRole('alert')).toContainText('Total bill berubah menjadi Rp6.000');
    await expect(dialog.getByText('Kembalian Rp4.000').first()).toBeVisible();
  });

  test('warns to give back the difference when the server total is lower than shown', async ({ page }) => {
    await mockApi(page, merchantRoutes({
      [`GET ${storePath('/pos-bills')}`]: () => apiSchema.posBillList.parse({
        items: [makeBill({ estimatedTotal: 1500, finalTotal: 4500 })],
        max: 5,
      }),
      [`POST ${storePath(`/pos-bills/${BILL_ID}/pay`)}`]: () => ({
        body: makeBill({
          status: 'selesai',
          estimatedTotal: 1500,
          finalTotal: 3000,
          history: [
            { status: 'bill_terbuka', at: new Date().toISOString() },
            { status: 'selesai', at: new Date().toISOString() },
          ],
        }),
      }),
    }));

    await page.goto('/pedagang/kasir');
    await page.getByLabel('Pilih transaksi atau bill aktif').first().selectOption(BILL_ID);
    await page.getByRole('button', { name: /Meja 2/ }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Bayar · Rp4\.500/ }).click();
    await dialog.getByLabel('Uang dari pembeli').fill('10000');
    await dialog.getByRole('button', { name: /Selesai bayar · Rp4\.500/ }).click();

    await expect(dialog.getByRole('heading', { name: 'Penjualan #88 selesai' })).toBeVisible();
    await expect(dialog.getByRole('alert')).toContainText('Total bill turun menjadi Rp3.000');
    await expect(dialog.getByText('Kembalian Rp7.000').first()).toBeVisible();
  });
});

import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkScreen } from './checks';
import { mockApi, ok, refused, uuid } from './mock-api';

const ORDER_ID = uuid(501);

test.describe('Lacak pesanan', () => {
  test('is on the landing page and the footer, and a code with the number shows the order right on the page, without the token in the address', async ({ page }) => {
    const order = {
      id: ORDER_ID, number: 'BK-2001', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 }, status: 'bayar_saat_ambil', storeName: 'Lapak Bu Siti', buyerName: 'Ani', source: 'web',
      paymentMethod: 'bayar_saat_ambil', pickupAt: '2026-12-08T02:00:00.000Z', itemPieceCount: null, note: null, estimatedTotal: 39_000, finalTotal: 39_000, pickupCode: null, qris: null, payTo: null, proofs: [],
      items: [{
        id: uuid(601), productId: uuid(101), unitId: uuid(201), productName: 'Kopi Kapal Api', unit: 'renceng', requestedQuantity: '3', finalQuantity: '3',
        unitPrice: 13_000, estimatedSubtotal: 39_000, finalSubtotal: 39_000, status: 'tersedia', allowSubstitute: false, replacesItemId: null, approval: null,
      }],
      history: [{ status: 'baru', at: '2026-12-08T01:00:00.000Z' }, { status: 'bayar_saat_ambil', at: '2026-12-08T01:00:01.000Z' }],
      createdAt: '2026-12-08T01:00:00.000Z',
    };
    const calls = await mockApi(page, {
      'POST /v1/orders/lookup': () => ok(apiSchema.orderLookup, { orderId: ORDER_ID, trackingToken: 'rahasia/token+1' }),
      [`GET /v1/orders/${ORDER_ID}`]: () => ({ body: order }),
    });
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Lacak pesanan' }).first()).toHaveAttribute('href', '/lacak');
    await page.goto('/lacak');
    await expect(page.getByRole('heading', { level: 1, name: 'Lacak pesanan' })).toBeVisible();
    await checkScreen(page);

    await page.getByLabel('Kode pesanan').fill('bk 7k3m9q');
    await page.getByLabel('Nomor WhatsApp saat memesan').fill('0812 3456 7890');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByRole('region', { name: 'Hasil pelacakan pesanan' })).toBeVisible();
    await expect(page.getByText('Kopi Kapal Api').first()).toBeVisible();
    // The secret stays out of the address, so it is not in history, a shared link or a screenshot of the bar.
    await expect(page).toHaveURL(/\/lacak$/);
    expect(calls.find((c) => c.key === 'POST /v1/orders/lookup')!.body).toEqual({ code: 'BK-7K3M9Q', phone: '0812 3456 7890' });
    await page.getByRole('button', { name: 'Cari pesanan lain' }).click();
    await expect(page.getByRole('region', { name: 'Hasil pelacakan pesanan' })).toHaveCount(0);
  });

  test('says what is wrong with the form before asking the server', async ({ page }) => {
    const calls = await mockApi(page, {});
    await page.goto('/lacak');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByText(/Kode pesanan terdiri dari 6 huruf dan angka/)).toBeVisible();
    await expect(page.getByText(/Isi nomor WhatsApp yang dipakai saat memesan/)).toBeVisible();
    await page.getByLabel('Kode pesanan').fill('BK-0K3M9Q');
    await page.getByLabel('Nomor WhatsApp saat memesan').fill('0812 3456 7890');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByText(/Kode pesanan terdiri dari 6 huruf dan angka/)).toBeVisible();
    expect(calls.filter((c) => c.key.startsWith('POST'))).toHaveLength(0);
  });

  test('shows the same words for a pair that does not match, and when there were too many tries', async ({ page }) => {
    let answer = refused(404, 'pesanan_tidak_ditemukan', 'Pesanan tidak ditemukan. Periksa kode dan nomor WhatsApp yang dipakai saat memesan.');
    await mockApi(page, { 'POST /v1/orders/lookup': () => answer });
    await page.goto('/lacak');
    await page.getByLabel('Kode pesanan').fill('BK-7K3M9Q');
    await page.getByLabel('Nomor WhatsApp saat memesan').fill('0812 3456 7890');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByText(/Pesanan tidak ditemukan\. Periksa kode/)).toBeVisible();
    await expect(page).toHaveURL(/\/lacak$/);
    answer = refused(429, 'terlalu_sering', 'Terlalu banyak percobaan. Coba lagi satu jam lagi, atau buka link pesanan dari WhatsApp.');
    await page.getByRole('button', { name: 'Lacak pesanan' }).click();
    await expect(page.getByText(/Terlalu banyak percobaan/)).toBeVisible();
    await checkScreen(page);
  });

  test('finds the running and the last 30 days of finished orders with a WhatsApp code when the buyer lost the code', async ({ page }) => {
    const calls = await mockApi(page, {
      'POST /v1/orders/find/request': () => ok(apiSchema.otpSent, { resendAfterSeconds: 60, expiresInSeconds: 300 }),
      'POST /v1/orders/find/verify': () => ok(apiSchema.foundOrders, {
        orders: [
          { orderId: ORDER_ID, trackingToken: 'tok', code: 'BK-7K3M9Q', storeName: 'Lapak Bu Siti', storeSlug: 'lapak-bu-siti', status: 'disiapkan', total: 39_000, createdAt: '2026-12-08T01:00:00.000Z' },
          { orderId: '7d0f2f3e-3a3c-4e7a-9a47-0d6f0c1b2a11', trackingToken: 'tok2', code: 'BK-2B4N8P', storeName: 'Lapak Pak Dedi', storeSlug: 'lapak-pak-dedi', status: 'selesai', total: 21_000, createdAt: '2026-12-01T01:00:00.000Z' },
        ],
      }),
    });
    await page.goto('/lacak');
    const card = page.getByRole('region', { name: 'Cari pesanan lewat WhatsApp' }).or(page.locator('[aria-label="Cari pesanan lewat WhatsApp"]'));
    await card.getByLabel('Nomor WhatsApp untuk kode').fill('081234567890');
    await card.getByRole('button', { name: 'Kirim kode' }).click();
    await expect(card).toContainText('Jangan bagikan kode ini kepada siapa pun.');
    await card.getByLabel('Kode 6 angka').fill('123456');
    await card.getByRole('button', { name: 'Lihat pesanan' }).click();
    await expect(card).toContainText('Lapak Bu Siti · BK-7K3M9Q');
    await expect(card.getByRole('region', { name: 'Sedang berjalan' })).toContainText('BK-7K3M9Q');
    const history = card.getByRole('region', { name: 'Riwayat 30 hari terakhir' });
    await expect(history).toContainText('Lapak Pak Dedi · BK-2B4N8P');
    await expect(history.getByRole('link', { name: 'Pesan lagi' })).toHaveAttribute('href', '/lapak-pak-dedi');
    await expect(card.getByRole('link', { name: 'Pesan lagi' })).toHaveCount(1);
    // The sign-in is only offered, so the next time the code is not needed; the way without it stays.
    await expect(card.getByRole('link', { name: 'Masuk agar tidak perlu kode lagi' })).toHaveAttribute('href', '/masuk?next=/pesanan');
    expect(calls.filter((c) => c.key.includes('/find/'))).toHaveLength(2);
  });
});

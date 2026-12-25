import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkScreen, SCREENSHOTS } from './checks';
import { mockApi, ok, refused, uuid } from './mock-api';

const ORDER_ID = uuid(501);
const TOKEN = 'rahasia-token-pesanan-001';

const ID = {
  cabai: uuid(101),
  cabaiKg: uuid(201),
  kopi: uuid(102),
  kopiRenceng: uuid(202),
  kopiAbc: uuid(103),
  kopiAbcRenceng: uuid(203),
  item1: uuid(601),
  item2: uuid(602),
  sub2: uuid(603),
};

function makeOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: ORDER_ID,
    number: 'BK-1042', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null,
    delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
    status: 'konfirmasi_harga',
    storeName: 'Lapak Bu Siti',
    buyerName: 'Bu Rina',
    source: 'web',
    paymentMethod: 'bayar_saat_ambil',
    pickupAt: '2026-12-07T03:00:00.000Z',
    itemPieceCount: null,
    note: 'Cabai yang segar ya Bu',
    estimatedTotal: 29_000,
    finalTotal: 31_500,
    pickupCode: null, qris: null, payTo: null, proofs: [],
    items: [
      {
        id: ID.item1, productId: ID.cabai, unitId: ID.cabaiKg, productName: 'Cabai Rawit Merah', unit: 'kg',
        requestedQuantity: '0.25', finalQuantity: '0.3', unitPrice: 60_000, estimatedSubtotal: 15_000,
        finalSubtotal: 18_000, status: 'tersedia', allowSubstitute: false, replacesItemId: null, approval: null,
      },
      {
        id: ID.item2, productId: ID.kopi, unitId: ID.kopiRenceng, productName: 'Kopi Kapal Api', unit: 'renceng',
        requestedQuantity: '1', finalQuantity: '0', unitPrice: 14_000, estimatedSubtotal: 14_000,
        finalSubtotal: 0, status: 'diganti', allowSubstitute: true, replacesItemId: null, approval: null,
      },
      {
        id: ID.sub2, productId: ID.kopiAbc, unitId: ID.kopiAbcRenceng, productName: 'Kopi ABC Susu', unit: 'renceng',
        requestedQuantity: '1', finalQuantity: '1', unitPrice: 13_500, estimatedSubtotal: 13_500,
        finalSubtotal: 13_500, status: 'tersedia', allowSubstitute: false, replacesItemId: ID.item2, approval: 'menunggu',
      },
    ],
    history: [
      { status: 'baru', at: '2026-12-07T02:00:00.000Z' },
      { status: 'konfirmasi_harga', at: '2026-12-07T02:10:00.000Z' },
    ],
    createdAt: '2026-12-07T02:00:00.000Z',
    ...overrides,
  };
}

test.describe('secret order status and substitution answer (T19 + C17)', () => {
  test('reads token from URL hash only, shows timeline, and approves substitute offer', async ({ page }) => {
    const seenHeaders: (string | undefined)[] = [];
    const seenUrls: string[] = [];
    let currentOrder = makeOrder();

    await mockApi(page, {
      [`GET /v1/orders/${ORDER_ID}`]: (request) => {
        seenHeaders.push(request.headers()['x-order-token']);
        seenUrls.push(request.url());
        return ok(apiSchema.order, currentOrder);
      },
      [`POST /v1/orders/${ORDER_ID}/substitutions`]: (request) => {
        seenHeaders.push(request.headers()['x-order-token']);
        seenUrls.push(request.url());
        const body = apiSchema.substitutionBody.parse(request.postDataJSON());
        expect(body.answers).toEqual([{ itemId: ID.sub2, approve: true }]);
        currentOrder = makeOrder({
          status: 'bayar_saat_ambil',
          items: [
            currentOrder.items[0]!,
            currentOrder.items[1]!,
            { ...currentOrder.items[2]!, approval: 'disetujui' },
          ],
          history: [
            ...currentOrder.history,
            { status: 'bayar_saat_ambil', at: '2026-12-07T02:15:00.000Z' },
          ],
        });
        return ok(apiSchema.order, currentOrder);
      },
    });

    await page.goto(`/pesanan/${ORDER_ID}#t=${TOKEN}`);

    await expect(page.getByRole('heading', { level: 1, name: /BK-7K3M9Q/ })).toBeVisible();
    await expect(page.getByText('Lapak Bu Siti')).toBeVisible();
    await expect(page.getByText('Menunggu total harga').first()).toBeVisible();
    await expect(page.getByText('1 renceng · Rp14.000 / renceng')).toBeVisible();
    await expect(page.getByText('Kopi ABC Susu')).toBeVisible();
    await expect(page.getByText('Total bila setuju ganti')).toBeVisible();
    await expect(page.getByText('Rp31.500').first()).toBeVisible();

    // Timeline reflects history entries.
    await expect(page.getByRole('list', { name: 'Riwayat pesanan' }).getByRole('listitem')).toHaveCount(2);

    await checkScreen(page);
    await page.screenshot({ path: `${SCREENSHOTS}/pesanan-pengganti-360.png`, fullPage: true });

    // Approve the substitute offer.
    await page.getByRole('button', { name: 'Setuju ganti' }).click();
    await expect(page.getByText('Pengganti disetujui')).toBeVisible();
    await expect(page.getByText('Total final')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Riwayat pesanan' }).getByRole('listitem')).toHaveCount(3);

    // Token sent via X-Order-Token header, never in any URL/query string.
    expect(seenHeaders).toEqual([TOKEN, TOKEN]);
    for (const url of seenUrls) expect(url).not.toContain(TOKEN);
  });

  test('rejects substitute offer and updates total without showing 0 quantity', async ({ page }) => {
    let currentOrder = makeOrder();
    await mockApi(page, {
      [`GET /v1/orders/${ORDER_ID}`]: () => ok(apiSchema.order, currentOrder),
      [`POST /v1/orders/${ORDER_ID}/substitutions`]: (request) => {
        const body = apiSchema.substitutionBody.parse(request.postDataJSON());
        expect(body.answers).toEqual([{ itemId: ID.sub2, approve: false }]);
        currentOrder = makeOrder({
          status: 'bayar_saat_ambil',
          finalTotal: 18_000,
          items: [
            currentOrder.items[0]!,
            currentOrder.items[1]!,
            { ...currentOrder.items[2]!, finalQuantity: '0', finalSubtotal: 0, approval: 'ditolak' },
          ],
          history: [
            ...currentOrder.history,
            { status: 'bayar_saat_ambil', at: '2026-12-07T02:15:00.000Z' },
          ],
        });
        return ok(apiSchema.order, currentOrder);
      },
    });

    await page.goto(`/pesanan/${ORDER_ID}#t=${TOKEN}`);
    await page.getByRole('button', { name: 'Tolak' }).click();
    await expect(page.getByText('Pengganti ditolak')).toBeVisible();
    await expect(page.getByText('1 renceng · Rp13.500 / renceng')).toBeVisible();
    await expect(page.getByText('Rp18.000').first()).toBeVisible();
  });

  test('shows pickup code when order is ready for pickup', async ({ page }) => {
    await mockApi(page, {
      [`GET /v1/orders/${ORDER_ID}`]: () =>
        ok(apiSchema.order, makeOrder({
          status: 'siap_diambil',
          pickupCode: '4829', qris: null,
          items: [makeOrder().items[0]!],
          history: [
            { status: 'baru', at: '2026-12-07T02:00:00.000Z' },
            { status: 'bayar_saat_ambil', at: '2026-12-07T02:05:00.000Z' },
            { status: 'disiapkan', at: '2026-12-07T02:10:00.000Z' },
            { status: 'siap_diambil', at: '2026-12-07T02:20:00.000Z' },
          ],
        })),
    });

    await page.goto(`/pesanan/${ORDER_ID}#t=${TOKEN}`);
    await expect(page.getByText('4829')).toBeVisible();
    await expect(page.getByText(/Sebutkan kode ini ke pedagang/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Batalkan pesanan' })).toHaveCount(0);
    await checkScreen(page);
    await page.screenshot({ path: `${SCREENSHOTS}/pesanan-kode-ambil-360.png`, fullPage: true });
  });

  test('lets buyer cancel before preparation starts', async ({ page }) => {
    let currentOrder = makeOrder({ status: 'baru', finalTotal: null, items: [makeOrder().items[0]!] });
    await mockApi(page, {
      [`GET /v1/orders/${ORDER_ID}`]: () => ok(apiSchema.order, currentOrder),
      [`POST /v1/orders/${ORDER_ID}/cancel`]: (request) => {
        const body = apiSchema.reasonBody.parse(request.postDataJSON());
        expect(body.reason).toBe('Salah pesan barang');
        currentOrder = {
          ...currentOrder,
          status: 'dibatalkan',
          history: [...currentOrder.history, { status: 'dibatalkan', at: '2026-12-07T02:12:00.000Z' }],
        };
        return ok(apiSchema.order, currentOrder);
      },
    });

    await page.goto(`/pesanan/${ORDER_ID}#t=${TOKEN}`);
    await page.getByRole('button', { name: 'Batalkan pesanan' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('radio', { name: 'Salah pesan barang' }).check();
    await checkScreen(page, 'dialog[open]');
    await dialog.getByRole('button', { name: 'Ya, batalkan' }).click();

    await expect(page.getByText('Dibatalkan').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Batalkan pesanan' })).toHaveCount(0);
  });

  test('shows helpful guidance when opened without token or session', async ({ page }) => {
    await mockApi(page, {
      [`GET /v1/orders/${ORDER_ID}`]: () =>
        refused(401, 'perlu_masuk', 'Buka lagi link pesanan dari WhatsApp, atau masuk dulu.'),
    });
    await page.goto(`/pesanan/${ORDER_ID}`);
    await expect(page.getByText(/Buka lagi link pesanan dari WhatsApp/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Masuk dengan nomor WhatsApp' }))
      .toHaveAttribute('href', `/masuk?next=${encodeURIComponent(`/pesanan/${ORDER_ID}`)}`);
    await checkScreen(page);
  });
  test('shows the ordered total, not a leftover delivery fee, on a cancelled delivery order', async ({ page }) => {
    const cancelled = makeOrder({
      status: 'dibatalkan', estimatedTotal: 29_000, finalTotal: 5_000,
      delivery: { method: 'kirim', address: 'Jl. Mawar 3', latitude: -7.5, longitude: 112.5, distanceKm: 1.2, fee: 5_000 },
      history: [{ status: 'baru', at: '2026-12-07T02:00:00.000Z' }, { status: 'dibatalkan', at: '2026-12-07T02:10:00.000Z' }],
    });
    await mockApi(page, { [`GET /v1/orders/${ORDER_ID}`]: () => ok(apiSchema.order, cancelled) });
    await page.goto(`/pesanan/${ORDER_ID}#${TOKEN}`);
    await expect(page.getByText('Total pesanan (dibatalkan)')).toBeVisible();
    await expect(page.getByText('Rp29.000').first()).toBeVisible();
    await expect(page.getByText('Total final')).toHaveCount(0);
  });
});

import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkScreen, SCREENSHOTS } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

const SLUG = 'lapak-bu-siti';

const ID = {
  store: uuid(1),
  catSayur: uuid(10),
  catMinuman: uuid(11),
  catSabun: uuid(12),
  cabai: uuid(101),
  cabaiKg: uuid(201),
  kopi: uuid(102),
  kopiSachet: uuid(202),
  kopiRenceng: uuid(203),
  kopiDus: uuid(204),
  sabun: uuid(103),
  sabunPcs: uuid(205),
  kangkung: uuid(104),
  kangkungIkat: uuid(206),
  order: uuid(501),
  orderItem1: uuid(601),
  orderItem2: uuid(602),
};

const STORE = {
  id: ID.store,
  slug: SLUG,
  name: 'Lapak Bu Siti',
  stall: 'Blok B No. 12',
  marketName: 'Pasar Baru',
  phone: '+6281234567890',
  openingHours: { open: '06:00', close: '13:00', days: [1, 2, 3, 4, 5, 6] },
  isAcceptingOrders: true,
  acceptsPrepay: true,
  rating: { average: null, count: 0 },
  latitude: null,
  longitude: null,
  delivery: { enabled: false, radiusKm: null, fee: 0 },
};

const CATALOG = {
  categories: [
    { id: ID.catSayur, name: 'Sayur & buah' },
    { id: ID.catMinuman, name: 'Kopi, teh & minuman' },
    { id: ID.catSabun, name: 'Sabun & perawatan diri' },
  ],
  items: [
    {
      id: ID.cabai,
      name: 'Cabai Rawit Merah',
      categoryId: ID.catSayur,
      kind: 'timbang' as const,
      photoId: null, priceDate: '2026-12-07', serviceDurationHours: null,
      units: [
        { id: ID.cabaiKg, name: 'kg', content: '1', isBase: true, price: 60_000, available: true, wholesale: null },
      ],
    },
    {
      id: ID.kangkung,
      name: 'Kangkung Segar',
      categoryId: ID.catSayur,
      kind: 'satuan' as const,
      photoId: null, priceDate: '2026-12-07', serviceDurationHours: null,
      units: [
        { id: ID.kangkungIkat, name: 'ikat', content: '1', isBase: true, price: 3_500, available: true, wholesale: null },
      ],
    },
    {
      id: ID.kopi,
      name: 'Kopi Kapal Api',
      categoryId: ID.catMinuman,
      kind: 'kemasan' as const,
      photoId: null, priceDate: null, serviceDurationHours: null,
      units: [
        { id: ID.kopiSachet, name: 'sachet', content: '1', isBase: true, price: 1_500, available: true, wholesale: null },
        {
          id: ID.kopiRenceng, name: 'renceng', content: '10', isBase: false, price: 14_000, available: true,
          wholesale: { price: 13_000, minQuantity: '3' },
        },
        { id: ID.kopiDus, name: 'dus', content: '40', isBase: false, price: 52_000, available: false, wholesale: null },
      ],
    },
    {
      id: ID.sabun,
      name: 'Sabun Lifebuoy',
      categoryId: ID.catSabun,
      kind: 'kemasan' as const,
      photoId: null, priceDate: null, serviceDurationHours: null,
      units: [
        { id: ID.sabunPcs, name: 'pcs', content: '1', isBase: true, price: 4_500, available: false, wholesale: null },
      ],
    },
  ],
  nextCursor: null,
};

function storeRoutes(overrides: Record<string, Responder> = {}): Record<string, Responder> {
  return {
    [`GET /v1/stores/${SLUG}`]: () => ok(apiSchema.publicStore, STORE),
    [`GET /v1/stores/${SLUG}/products`]: () => ok(apiSchema.publicProductList, CATALOG),
    ...overrides,
  };
}

test.describe('public store catalogue and cart (T16 + C17)', () => {
  test('shows store info, category filter, search, multi-unit, wholesale, and out-of-stock on 360px', async ({ page }) => {
    await mockApi(page, storeRoutes());
    await page.goto(`/${SLUG}`);

    await expect(page.getByRole('heading', { level: 1, name: 'Lapak Bu Siti' })).toBeVisible();
    await expect(page.getByText('Blok B No. 12 · Pasar Baru')).toBeVisible();
    await expect(page.getByText('Sen–Sab · 06:00–13:00')).toBeVisible();

    // Out-of-stock item is clearly marked and cannot be added.
    const soapCard = page.locator('article', { hasText: 'Sabun Lifebuoy' });
    await expect(soapCard.getByText('Habis', { exact: true })).toBeVisible();
    await expect(soapCard.getByRole('button', { name: /Tambah/ })).toHaveCount(0);

    // Multi-unit selection updates price, content and wholesale info.
    const kopiCard = page.locator('article', { hasText: 'Kopi Kapal Api' });
    await expect(kopiCard).toContainText('Rp1.500');
    await kopiCard.getByRole('button', { name: /renceng/ }).click();
    await expect(kopiCard).toContainText('Rp14.000');
    await expect(kopiCard).toContainText('isi 10 sachet');
    await expect(kopiCard).toContainText('Grosir Rp13.000 / renceng mulai 3 renceng');

    // Out-of-stock unit shows unavailable notice when picked.
    await kopiCard.getByRole('button', { name: /dus/ }).click();
    await expect(kopiCard.getByText('Satuan ini sedang habis')).toBeVisible();
    await kopiCard.getByRole('button', { name: /renceng/ }).click();

    // Category filter & search.
    await page.getByRole('button', { name: 'Sayur & buah' }).click();
    await expect(page.getByText('Cabai Rawit Merah')).toBeVisible();
    await expect(page.getByText('Kopi Kapal Api')).toBeHidden();

    await page.getByRole('button', { name: 'Semua' }).click();
    await page.getByLabel('Cari barang').fill('cabai');
    await expect(page.getByText('Cabai Rawit Merah')).toBeVisible();
    await expect(page.getByText('Kangkung Segar')).toBeHidden();
    await page.getByLabel('Cari barang').fill('');

    await checkScreen(page);
    await page.screenshot({ path: `${SCREENSHOTS}/toko-katalog-360.png`, fullPage: true });
  });

  test('persists weighed quick-pick, wholesale multi-unit, and substitute permission across reload', async ({ page }) => {
    await mockApi(page, storeRoutes());
    await page.goto(`/${SLUG}`);

    // Pick 1/4 kg of weighed chillies with a single tap.
    const cabaiCard = page.locator('article', { hasText: 'Cabai Rawit Merah' });
    await cabaiCard.getByRole('button', { name: '¼ kg' }).click();
    await expect(page.getByText('Rp15.000').first()).toBeVisible();

    // Pick 3 renceng of coffee to trigger wholesale pricing (3 x Rp13.000 = Rp39.000).
    const kopiCard = page.locator('article', { hasText: 'Kopi Kapal Api' });
    await kopiCard.getByRole('button', { name: /renceng/ }).click();
    await kopiCard.getByRole('button', { name: 'Tambah ke keranjang' }).click();
    await kopiCard.getByRole('button', { name: 'Tambah 1 renceng' }).click();
    await kopiCard.getByRole('button', { name: 'Tambah 1 renceng' }).click();
    await expect(kopiCard.getByText('Harga grosir')).toBeVisible();

    // Sticky cart bar shows 2 items and Rp54.000 (15.000 + 39.000).
    await page.getByRole('button', { name: /Keranjang ·/ }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByRole('heading', { name: 'Keranjang belanja' })).toBeVisible();
    await expect(dialog).toContainText('Rp54.000');

    // Allow substitute only for Kopi Kapal Api.
    const kopiRow = dialog.locator('li', { hasText: 'Kopi Kapal Api' });
    await kopiRow.getByRole('checkbox', { name: /Boleh diganti merek lain/ }).check();
    await checkScreen(page, 'dialog[open]');
    await page.screenshot({ path: `${SCREENSHOTS}/toko-keranjang-360.png`, fullPage: true });

    // Reload the page: cart items, quantities, and substitute permission survive.
    await page.reload();
    await expect(page.getByRole('button', { name: /Keranjang ·/ })).toContainText('2 barang');
    await expect(page.getByRole('button', { name: /Keranjang ·/ })).toContainText('Rp54.000');
    await page.getByRole('button', { name: /Keranjang ·/ }).click();
    const reloadedKopi = page.locator('dialog[open] li', { hasText: 'Kopi Kapal Api' });
    await expect(reloadedKopi.getByRole('checkbox', { name: /Boleh diganti merek lain/ })).toBeChecked();
    const reloadedCabai = page.locator('dialog[open] li', { hasText: 'Cabai Rawit Merah' });
    await expect(reloadedCabai.getByRole('checkbox', { name: /Boleh diganti merek lain/ })).not.toBeChecked();
  });

  test('says delivery cannot be ordered yet when the store takes no prepayment, instead of a dead end', async ({ page }) => {
    const noPrepay = { ...STORE, acceptsPrepay: false, latitude: -7.25, longitude: 112.75, delivery: { enabled: true, radiusKm: 1, fee: 2_000 } };
    await mockApi(page, storeRoutes({ [`GET /v1/stores/${SLUG}`]: () => ok(apiSchema.publicStore, noPrepay) }));
    await page.goto(`/${SLUG}`);
    await page.locator('article', { hasText: 'Cabai Rawit Merah' }).getByRole('button', { name: '¼ kg' }).click();
    await page.getByRole('button', { name: /Keranjang ·/ }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('button', { name: 'Lanjut isi data pemesan' }).click();
    await expect(dialog.getByText(/belum menerima bayar di muka, jadi pesanan kirim belum bisa dibuat/)).toBeVisible();
    await dialog.getByRole('radio', { name: /Kirim ke lokasi/ }).check();
    await expect(dialog.getByText(/hanya bisa dibuat oleh pelanggan yang sudah beberapa kali selesai belanja/)).toBeVisible();
  });

  test('validates guest checkout, reuses Idempotency-Key on retry, and clears cart on success', async ({ page }) => {
    const idempotencyKeys: string[] = [];
    let attempt = 0;

    let orderTokenSeen: string | undefined;
    const calls = await mockApi(page, storeRoutes({
      [`GET /v1/orders/${ID.order}`]: (request) => {
        orderTokenSeen = request.headers()['x-order-token'];
        return ok(apiSchema.order, {
          id: ID.order,
          number: 'BK-1042', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
          status: 'baru',
          storeName: STORE.name,
          buyerName: 'Bu Rina',
          source: 'web',
          paymentMethod: 'bayar_saat_ambil',
          pickupAt: '2026-12-07T03:00:00.000Z',
          itemPieceCount: null,
          note: 'Cabai yang segar ya Bu',
          estimatedTotal: 54_000,
          finalTotal: null,
          pickupCode: null, qris: null, payTo: null, proofs: [],
          items: [
            {
              id: ID.orderItem1, productId: ID.cabai, unitId: ID.cabaiKg, productName: 'Cabai Rawit Merah', unit: 'kg',
              requestedQuantity: '0.25', finalQuantity: null, unitPrice: 60_000, estimatedSubtotal: 15_000,
              finalSubtotal: null, status: 'tersedia', allowSubstitute: false, replacesItemId: null, approval: null,
            },
            {
              id: ID.orderItem2, productId: ID.kopi, unitId: ID.kopiRenceng, productName: 'Kopi Kapal Api', unit: 'renceng',
              requestedQuantity: '3', finalQuantity: null, unitPrice: 13_000, estimatedSubtotal: 39_000,
              finalSubtotal: null, status: 'tersedia', allowSubstitute: true, replacesItemId: null, approval: null,
            },
          ],
          history: [{ status: 'baru', at: '2026-12-07T02:00:00.000Z' }],
          createdAt: '2026-12-07T02:00:00.000Z',
        });
      },
      [`POST /v1/stores/${SLUG}/orders`]: (request) => {
        attempt += 1;
        const key = request.headers()['idempotency-key'] ?? '';
        idempotencyKeys.push(key);
        if (attempt === 1) {
          return refused(503, 'server_sibuk', 'Koneksi sedang sibuk, coba kirim lagi.');
        }
        const body = apiSchema.createOrderBody.parse(request.postDataJSON());
        return ok(apiSchema.orderCreated, {
          trackingToken: 'rahasia-token-tidak-boleh-dibocorkan',
          order: {
            id: ID.order,
            number: 'BK-1042', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
            status: 'baru',
            storeName: STORE.name,
            buyerName: body.buyerName,
            source: 'web',
            paymentMethod: 'bayar_saat_ambil',
            pickupAt: body.pickupAt,
            itemPieceCount: null,
            note: body.note ?? null,
            estimatedTotal: 54_000,
            finalTotal: null,
            pickupCode: null, qris: null, payTo: null, proofs: [],
            items: [
              {
                id: ID.orderItem1, productId: ID.cabai, unitId: ID.cabaiKg, productName: 'Cabai Rawit Merah', unit: 'kg',
                requestedQuantity: '0.25', finalQuantity: null, unitPrice: 60_000, estimatedSubtotal: 15_000,
                finalSubtotal: null, status: 'tersedia', allowSubstitute: false, replacesItemId: null, approval: null,
              },
              {
                id: ID.orderItem2, productId: ID.kopi, unitId: ID.kopiRenceng, productName: 'Kopi Kapal Api', unit: 'renceng',
                requestedQuantity: '3', finalQuantity: null, unitPrice: 13_000, estimatedSubtotal: 39_000,
                finalSubtotal: null, status: 'tersedia', allowSubstitute: true, replacesItemId: null, approval: null,
              },
            ],
            history: [{ status: 'baru', at: '2026-12-07T02:00:00.000Z' }],
            createdAt: '2026-12-07T02:00:00.000Z',
          },
        }, 201);
      },
    }));

    await page.goto(`/${SLUG}`);
    await page.locator('article', { hasText: 'Cabai Rawit Merah' }).getByRole('button', { name: '¼ kg' }).click();
    const kopiCard = page.locator('article', { hasText: 'Kopi Kapal Api' });
    await kopiCard.getByRole('button', { name: /renceng/ }).click();
    await kopiCard.getByRole('button', { name: 'Tambah ke keranjang' }).click();
    await kopiCard.getByRole('button', { name: 'Tambah 1 renceng' }).click();
    await kopiCard.getByRole('button', { name: 'Tambah 1 renceng' }).click();

    await page.getByRole('button', { name: /Keranjang ·/ }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.locator('li', { hasText: 'Kopi Kapal Api' }).getByRole('checkbox', { name: /Boleh diganti merek lain/ }).check();
    await dialog.getByRole('button', { name: 'Lanjut isi data pemesan' }).click();

    // Submitting empty form shows plain Indonesian errors without calling API.
    await dialog.getByRole('button', { name: 'Kirim pesanan' }).click();
    await expect(dialog.getByText('Nama minimal 2 huruf')).toBeVisible();
    await expect(dialog.getByText('Nomor WhatsApp tidak valid')).toBeVisible();
    expect(calls.filter((c) => c.key.startsWith('POST'))).toHaveLength(0);

    // Fill checkout fields.
    await dialog.getByLabel('Nama Anda').fill('Bu Rina');
    await dialog.getByLabel('Nomor WhatsApp').fill('0812 3456 7890');
    await dialog.getByRole('radio', { name: '1 jam lagi' }).check();
    await dialog.getByLabel('Catatan untuk pedagang').fill('Cabai yang segar ya Bu');
    await checkScreen(page, 'dialog[open]');
    await page.screenshot({ path: `${SCREENSHOTS}/toko-checkout-360.png`, fullPage: true });

    // First attempt fails (503), retry succeeds with the exact same Idempotency-Key.
    await dialog.getByRole('button', { name: 'Kirim pesanan' }).click();
    await expect(dialog.getByText('Koneksi sedang sibuk, coba kirim lagi.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Kirim pesanan' }).click();

    await expect(dialog.getByRole('heading', { name: 'Pesanan terkirim' })).toBeVisible();
    await expect(dialog.getByText('BK-7K3M9Q', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Lihat status pesanan' }))
      .toHaveAttribute('href', `/pesanan/${ID.order}#t=rahasia-token-tidak-boleh-dibocorkan`);
    await checkScreen(page, 'dialog[open]');
    expect(idempotencyKeys).toHaveLength(2);
    expect(idempotencyKeys[0]!.length).toBeGreaterThanOrEqual(8);
    expect(idempotencyKeys[0]).toBe(idempotencyKeys[1]);

    const sent = calls.find((c) => c.key === `POST /v1/stores/${SLUG}/orders`)?.body as Record<string, unknown>;
    expect(sent).toMatchObject({
      buyerName: 'Bu Rina',
      buyerPhone: '+6281234567890',
      source: 'web',
      note: 'Cabai yang segar ya Bu',
      items: [
        { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0.25', allowSubstitute: false },
        { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '3', allowSubstitute: true },
      ],
    });

    // Cart is cleared after order creation, and clicking "Lihat status pesanan" carries the hash token.
    await dialog.getByRole('link', { name: 'Lihat status pesanan' }).click();
    await expect(page).toHaveURL(new RegExp(`/pesanan/${ID.order}#t=rahasia-token-tidak-boleh-dibocorkan$`));
    await expect(page.getByRole('heading', { level: 1, name: /BK-7K3M9Q/ })).toBeVisible();
    expect(orderTokenSeen).toBe('rahasia-token-tidak-boleh-dibocorkan');

    await page.goto(`/${SLUG}`);
    await expect(page.getByRole('button', { name: /Keranjang ·/ })).toHaveCount(0);
  });

  test('disables ordering and offers WhatsApp link when store is not accepting online orders', async ({ page }) => {
    await mockApi(page, storeRoutes({
      [`GET /v1/stores/${SLUG}`]: () => ok(apiSchema.publicStore, { ...STORE, isAcceptingOrders: false }),
    }));
    await page.goto(`/${SLUG}`);

    await expect(page.getByText('Sedang tidak menerima pesanan online')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Hubungi lewat WhatsApp' }))
      .toHaveAttribute('href', 'https://wa.me/6281234567890');
    await checkScreen(page);
  });

  test('hides prepayment option when store does not accept prepay yet, and submits bayar_saat_ambil', async ({ page }) => {
    const sentBodies: Record<string, unknown>[] = [];
    await mockApi(page, storeRoutes({
      [`GET /v1/stores/${SLUG}`]: () => ok(apiSchema.publicStore, { ...STORE, acceptsPrepay: false }),
      [`POST /v1/stores/${SLUG}/orders`]: (request) => {
        const body = apiSchema.createOrderBody.parse(request.postDataJSON());
        sentBodies.push(body);
        return ok(apiSchema.orderCreated, {
          trackingToken: 'rahasia-token-baru',
          order: {
            id: ID.order,
            number: 'BK-1043', code: 'BK-7K3M9R', phoneConfirmed: false, storeSlug: SLUG, parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
            status: 'baru',
            storeName: STORE.name,
            buyerName: body.buyerName,
            source: 'web',
            paymentMethod: body.paymentMethod,
            pickupAt: body.pickupAt,
            itemPieceCount: null,
            note: body.note ?? null,
            estimatedTotal: 15_000,
            finalTotal: null,
            pickupCode: null, qris: null, payTo: null, proofs: [],
            items: [
              {
                id: ID.orderItem1, productId: ID.cabai, unitId: ID.cabaiKg, productName: 'Cabai Rawit Merah', unit: 'kg',
                requestedQuantity: '0.25', finalQuantity: null, unitPrice: 60_000, estimatedSubtotal: 15_000,
                finalSubtotal: null, status: 'tersedia', allowSubstitute: false, replacesItemId: null, approval: null,
              },
            ],
            history: [{ status: 'baru', at: '2026-12-07T02:00:00.000Z' }],
            createdAt: '2026-12-07T02:00:00.000Z',
          },
        }, 201);
      },
    }));

    await page.goto(`/${SLUG}`);
    await page.locator('article', { hasText: 'Cabai Rawit Merah' }).getByRole('button', { name: '¼ kg' }).click();
    await page.getByRole('button', { name: /Keranjang ·/ }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('button', { name: 'Lanjut isi data pemesan' }).click();

    await expect(dialog.getByRole('radio', { name: /Bayar saat ambil/ })).toBeChecked();
    await expect(dialog.getByText('Bayar di muka')).toHaveCount(0);

    await dialog.getByLabel('Nama Anda').fill('Bu Rina');
    await dialog.getByLabel('Nomor WhatsApp').fill('0812 3456 7890');
    await dialog.getByRole('button', { name: 'Kirim pesanan' }).click();

    await expect(dialog.getByRole('heading', { name: 'Pesanan terkirim' })).toBeVisible();
    expect(sentBodies).toHaveLength(1);
    expect(sentBodies[0]?.paymentMethod).toBe('bayar_saat_ambil');
  });

  test('shows a friendly message when store is not found', async ({ page }) => {
    await mockApi(page, {
      [`GET /v1/stores/${SLUG}`]: () => refused(404, 'toko_tidak_ditemukan', 'Toko tidak ditemukan atau sedang tidak aktif.'),
      [`GET /v1/stores/${SLUG}/products`]: () => refused(404, 'toko_tidak_ditemukan', 'Toko tidak ditemukan atau sedang tidak aktif.'),
    });
    await page.goto(`/${SLUG}`);
    await expect(page.getByText('Toko tidak ditemukan atau sedang tidak aktif.')).toBeVisible();
    await checkScreen(page);
  });
});

test('shows the photo of a product in the catalogue, at a fixed size, and nothing for a product without one', async ({ page }) => {
  const withPhoto = { ...CATALOG, items: CATALOG.items.map((item) => (item.id === ID.cabai ? { ...item, photoId: uuid(900) } : item)) };
  await mockApi(page, storeRoutes({ [`GET /v1/stores/${SLUG}/products`]: () => ok(apiSchema.publicProductList, withPhoto) }));
  await page.route('**/api/v1/stores/**/photo/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }));
  await page.goto(`/${SLUG}`);
  const photo = page.getByRole('img', { name: 'Cabai Rawit Merah' });
  await expect(photo).toHaveAttribute('src', `/api/v1/stores/${SLUG}/products/${ID.cabai}/photo/${uuid(900)}`);
  await expect(photo).toHaveAttribute('loading', 'lazy');
  await expect(page.getByRole('img')).toHaveCount(1);
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await checkScreen(page);
});

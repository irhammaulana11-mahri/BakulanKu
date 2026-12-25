import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import type { ResponseOf } from '@/lib/api';
import { checkScreen, SCREENSHOTS } from './checks';
import { mockApi, ok, uuid } from './mock-api';

const SLUG = 'lapak-bu-siti';
const TOKEN = 'token-rahasia-pembeli-t27';

const ID = {
  store: uuid(1),
  catSayur: uuid(10),
  catMinuman: uuid(11),
  cabai: uuid(101),
  cabaiKg: uuid(201),
  kopi: uuid(102),
  kopiSachet: uuid(202),
  kopiRenceng: uuid(203),
  kopiAbc: uuid(103),
  kopiAbcRenceng: uuid(204),
  order: uuid(501),
  item1: uuid(601),
  item2: uuid(602),
  sub2: uuid(603),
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
  ],
  items: [
    {
      id: ID.cabai,
      name: 'Cabai Rawit Merah',
      categoryId: ID.catSayur,
      kind: 'timbang' as const,
      photoId: null, serviceDurationHours: null, priceDate: '2026-12-08',
      units: [{ id: ID.cabaiKg, name: 'kg', content: '1', isBase: true, price: 60_000, available: true, wholesale: null }],
    },
    {
      id: ID.kopi,
      name: 'Kopi Kapal Api',
      categoryId: ID.catMinuman,
      kind: 'kemasan' as const,
      photoId: null, serviceDurationHours: null, priceDate: null,
      units: [
        { id: ID.kopiSachet, name: 'sachet', content: '1', isBase: true, price: 1_500, available: true, wholesale: null },
        {
          id: ID.kopiRenceng, name: 'renceng', content: '10', isBase: false, price: 14_000, available: true,
          wholesale: { price: 13_000, minQuantity: '3' },
        },
      ],
    },
  ],
  nextCursor: null,
};

type Order = ResponseOf<'getOrder'>;

test.describe('buyer end-to-end journeys (T27)', () => {
  test('packaged-only journey: multi-unit wholesale -> direct accept -> ready for pickup -> completed', async ({ page }) => {
    let currentOrder: Order | null = null;

    await mockApi(page, {
      [`GET /v1/stores/${SLUG}`]: () => ok(apiSchema.publicStore, STORE),
      [`GET /v1/stores/${SLUG}/products`]: () => ok(apiSchema.publicProductList, CATALOG),
      [`POST /v1/stores/${SLUG}/orders`]: (request) => {
        const body = apiSchema.createOrderBody.parse(request.postDataJSON());
        expect(body.items).toEqual([
          { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '3', allowSubstitute: false },
        ]);
        currentOrder = {
          id: ID.order,
          number: 'BK-2001', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null,
          delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
          status: 'bayar_saat_ambil',
          storeName: STORE.name,
          buyerName: body.buyerName,
          source: 'web',
          paymentMethod: 'bayar_saat_ambil',
          pickupAt: body.pickupAt,
          itemPieceCount: null,
          note: body.note ?? null,
          estimatedTotal: 39_000,
          finalTotal: 39_000,
          pickupCode: null, qris: null, payTo: null, proofs: [],
          items: [
            {
              id: ID.item1, productId: ID.kopi, unitId: ID.kopiRenceng, productName: 'Kopi Kapal Api', unit: 'renceng',
              requestedQuantity: '3', finalQuantity: '3', unitPrice: 13_000, estimatedSubtotal: 39_000,
              finalSubtotal: 39_000, status: 'tersedia', allowSubstitute: false, replacesItemId: null, approval: null,
            },
          ],
          history: [
            { status: 'baru', at: '2026-12-08T01:00:00.000Z' },
            { status: 'bayar_saat_ambil', at: '2026-12-08T01:00:01.000Z' },
          ],
          createdAt: '2026-12-08T01:00:00.000Z',
        };
        return ok(apiSchema.orderCreated, { order: currentOrder, trackingToken: TOKEN }, 201);
      },
      [`GET /v1/orders/${ID.order}`]: (request) => {
        expect(request.headers()['x-order-token']).toBe(TOKEN);
        expect(request.url()).not.toContain(TOKEN);
        return ok(apiSchema.order, currentOrder!);
      },
    });

    await page.goto(`/${SLUG}`);
    const kopiCard = page.locator('article', { hasText: 'Kopi Kapal Api' });
    await kopiCard.getByRole('button', { name: /renceng/ }).click();
    await kopiCard.getByRole('button', { name: 'Tambah ke keranjang' }).click();
    await kopiCard.getByRole('button', { name: 'Tambah 1 renceng' }).click();
    await kopiCard.getByRole('button', { name: 'Tambah 1 renceng' }).click();
    await expect(kopiCard.getByText('Harga grosir')).toBeVisible();

    // Cart survives reload before checkout.
    await page.reload();
    await page.getByRole('button', { name: /Keranjang/ }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('button', { name: 'Lanjut isi data pemesan' }).click();
    await dialog.getByLabel('Nama Anda').fill('Pak Budi');
    await dialog.getByLabel('Nomor WhatsApp').fill('081234567890');
    await dialog.getByRole('button', { name: 'Kirim pesanan' }).click();

    await expect(dialog.getByText('Pesanan langsung diterima')).toBeVisible();
    await dialog.getByRole('link', { name: 'Lihat status pesanan' }).click();
    await expect(page).toHaveURL(new RegExp(`/pesanan/${ID.order}#t=${TOKEN}$`));
    const history = page.getByRole('list', { name: 'Riwayat pesanan' }).getByRole('listitem');
    await expect(history.last()).toContainText('Bayar saat ambil');
    await expect(page.getByText('Rp39.000').first()).toBeVisible();

    // Merchant marks order ready for pickup with 4-digit code.
    currentOrder = {
      ...currentOrder!,
      status: 'siap_diambil',
      pickupCode: '7391', qris: null, payTo: null, proofs: [],
      history: [
        ...currentOrder!.history,
        { status: 'disiapkan', at: '2026-12-08T01:05:00.000Z' },
        { status: 'siap_diambil', at: '2026-12-08T01:12:00.000Z' },
      ],
    };
    await page.getByRole('button', { name: 'Perbarui' }).click();
    await expect(page.getByText('7391')).toBeVisible();
    await checkScreen(page);

    // Merchant completes pickup: order reaches Selesai and pickup code hides.
    currentOrder = {
      ...currentOrder!,
      status: 'selesai',
      pickupCode: null, qris: null, payTo: null, proofs: [],
      history: [
        ...currentOrder!.history,
        { status: 'selesai', at: '2026-12-08T01:25:00.000Z' },
      ],
    };
    await page.getByRole('button', { name: 'Perbarui' }).click();
    await expect(page.getByText('Selesai').first()).toBeVisible();
    await expect(page.getByText('7391')).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Riwayat pesanan' }).getByRole('listitem')).toHaveCount(5);
    await checkScreen(page);
  });

  test('weighed + substitute journey: allow substitute -> merchant offers replacement -> buyer approves -> ready for pickup', async ({ page }) => {
    let currentOrder: Order | null = null;

    await mockApi(page, {
      [`GET /v1/stores/${SLUG}`]: () => ok(apiSchema.publicStore, STORE),
      [`GET /v1/stores/${SLUG}/products`]: () => ok(apiSchema.publicProductList, CATALOG),
      [`POST /v1/stores/${SLUG}/orders`]: (request) => {
        const body = apiSchema.createOrderBody.parse(request.postDataJSON());
        expect(body.items).toEqual([
          { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0.25', allowSubstitute: false },
          { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '1', allowSubstitute: true },
        ]);
        currentOrder = {
          id: ID.order,
          number: 'BK-2002', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null,
          delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
          status: 'baru',
          storeName: STORE.name,
          buyerName: body.buyerName,
          source: 'web',
          paymentMethod: 'bayar_saat_ambil',
          pickupAt: body.pickupAt,
          itemPieceCount: null,
          note: null,
          estimatedTotal: 29_000,
          finalTotal: null,
          pickupCode: null, qris: null, payTo: null, proofs: [],
          items: [
            {
              id: ID.item1, productId: ID.cabai, unitId: ID.cabaiKg, productName: 'Cabai Rawit Merah', unit: 'kg',
              requestedQuantity: '0.25', finalQuantity: null, unitPrice: 60_000, estimatedSubtotal: 15_000,
              finalSubtotal: null, status: 'tersedia', allowSubstitute: false, replacesItemId: null, approval: null,
            },
            {
              id: ID.item2, productId: ID.kopi, unitId: ID.kopiRenceng, productName: 'Kopi Kapal Api', unit: 'renceng',
              requestedQuantity: '1', finalQuantity: null, unitPrice: 14_000, estimatedSubtotal: 14_000,
              finalSubtotal: null, status: 'tersedia', allowSubstitute: true, replacesItemId: null, approval: null,
            },
          ],
          history: [{ status: 'baru', at: '2026-12-08T02:00:00.000Z' }],
          createdAt: '2026-12-08T02:00:00.000Z',
        };
        return ok(apiSchema.orderCreated, { order: currentOrder, trackingToken: TOKEN }, 201);
      },
      [`GET /v1/orders/${ID.order}`]: () => ok(apiSchema.order, currentOrder!),
      [`POST /v1/orders/${ID.order}/substitutions`]: (request) => {
        const body = apiSchema.substitutionBody.parse(request.postDataJSON());
        expect(body.answers).toEqual([{ itemId: ID.sub2, approve: true }]);
        currentOrder = {
          ...currentOrder!,
          status: 'bayar_saat_ambil',
          items: [
            currentOrder!.items[0]!,
            currentOrder!.items[1]!,
            { ...currentOrder!.items[2]!, approval: 'disetujui' },
          ],
          history: [
            ...currentOrder!.history,
            { status: 'bayar_saat_ambil', at: '2026-12-08T02:08:00.000Z' },
          ],
        };
        return ok(apiSchema.order, currentOrder);
      },
    });

    await page.goto(`/${SLUG}`);
    await page.locator('article', { hasText: 'Cabai Rawit Merah' }).getByRole('button', { name: '¼ kg' }).click();
    const kopiCard = page.locator('article', { hasText: 'Kopi Kapal Api' });
    await kopiCard.getByRole('button', { name: /renceng/ }).click();
    await kopiCard.getByRole('button', { name: 'Tambah ke keranjang' }).click();

    await page.getByRole('button', { name: /Keranjang/ }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.locator('li', { hasText: 'Kopi Kapal Api' }).getByRole('checkbox', { name: 'Boleh diganti merek lain' }).check();
    await dialog.getByRole('button', { name: 'Lanjut isi data pemesan' }).click();
    await dialog.getByLabel('Nama Anda').fill('Bu Rina');
    await dialog.getByLabel('Nomor WhatsApp').fill('081234567890');
    await dialog.getByRole('button', { name: 'Kirim pesanan' }).click();

    await dialog.getByRole('link', { name: 'Lihat status pesanan' }).click();
    await expect(page).toHaveURL(new RegExp(`/pesanan/${ID.order}#t=${TOKEN}$`));
    await expect(page.getByText('Pesanan baru').first()).toBeVisible();

    // Merchant weighs chillies to 0.3 kg and offers a substitute for coffee.
    currentOrder = {
      ...currentOrder!,
      status: 'konfirmasi_harga',
      finalTotal: 31_500,
      items: [
        { ...currentOrder!.items[0]!, finalQuantity: '0.3', finalSubtotal: 18_000 },
        { ...currentOrder!.items[1]!, finalQuantity: '0', finalSubtotal: 0, status: 'diganti' },
        {
          id: ID.sub2, productId: ID.kopiAbc, unitId: ID.kopiAbcRenceng, productName: 'Kopi ABC Susu', unit: 'renceng',
          requestedQuantity: '1', finalQuantity: '1', unitPrice: 13_500, estimatedSubtotal: 13_500,
          finalSubtotal: 13_500, status: 'tersedia', allowSubstitute: false, replacesItemId: ID.item2, approval: 'menunggu',
        },
      ],
      history: [
        ...currentOrder!.history,
        { status: 'konfirmasi_harga', at: '2026-12-08T02:05:00.000Z' },
      ],
    };

    await page.getByRole('button', { name: 'Perbarui' }).click();
    await expect(page.getByText('Total bila setuju ganti')).toBeVisible();
    await expect(page.getByText('Kopi ABC Susu')).toBeVisible();
    await page.getByRole('button', { name: 'Setuju ganti' }).click();

    await expect(page.getByText('Pengganti disetujui')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Riwayat pesanan' }).getByRole('listitem').last()).toContainText('Bayar saat ambil');
    await expect(page.getByText('Total final')).toBeVisible();
    await expect(page.getByText('Rp31.500').first()).toBeVisible();

    // Merchant prepares and marks ready for pickup.
    currentOrder = {
      ...currentOrder!,
      status: 'siap_diambil',
      pickupCode: '8420', qris: null, payTo: null, proofs: [],
      history: [
        ...currentOrder!.history,
        { status: 'disiapkan', at: '2026-12-08T02:10:00.000Z' },
        { status: 'siap_diambil', at: '2026-12-08T02:15:00.000Z' },
      ],
    };
    await page.getByRole('button', { name: 'Perbarui' }).click();
    await expect(page.getByText('8420')).toBeVisible();
    await checkScreen(page);
    await page.screenshot({ path: `${SCREENSHOTS}/alur-pembeli-siap-360.png`, fullPage: true });
  });

  test('rejecting the only substitute cancels the order automatically', async ({ page }) => {
    let currentOrder: Order = {
      id: ID.order,
      number: 'BK-2003', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null,
      delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
      status: 'konfirmasi_harga',
      storeName: STORE.name,
      buyerName: 'Bu Rina',
      source: 'web',
      paymentMethod: 'bayar_saat_ambil',
      pickupAt: null,
      itemPieceCount: null,
      note: null,
      estimatedTotal: 14_000,
      finalTotal: 13_500,
      pickupCode: null, qris: null, payTo: null, proofs: [],
      items: [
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
        { status: 'baru', at: '2026-12-08T03:00:00.000Z' },
        { status: 'konfirmasi_harga', at: '2026-12-08T03:03:00.000Z' },
      ],
      createdAt: '2026-12-08T03:00:00.000Z',
    };

    await mockApi(page, {
      [`GET /v1/orders/${ID.order}`]: () => ok(apiSchema.order, currentOrder),
      [`POST /v1/orders/${ID.order}/substitutions`]: (request) => {
        const body = apiSchema.substitutionBody.parse(request.postDataJSON());
        expect(body.answers).toEqual([{ itemId: ID.sub2, approve: false }]);
        currentOrder = {
          ...currentOrder,
          status: 'dibatalkan',
          finalTotal: 0,
          items: [
            { ...currentOrder.items[0]!, status: 'habis' },
            { ...currentOrder.items[1]!, status: 'habis', finalQuantity: '0', finalSubtotal: 0, approval: 'ditolak' },
          ],
          history: [
            ...currentOrder.history,
            { status: 'dibatalkan', at: '2026-12-08T03:05:00.000Z' },
          ],
        };
        return ok(apiSchema.order, currentOrder);
      },
    });

    await page.goto(`/pesanan/${ID.order}#t=${TOKEN}`);
    await page.getByRole('button', { name: 'Tolak' }).click();
    await expect(page.getByText('Pengganti ditolak')).toBeVisible();
    await expect(page.getByText('Habis', { exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Riwayat pesanan' }).getByRole('listitem').last()).toContainText('Dibatalkan');
    await expect(page.getByRole('button', { name: 'Batalkan pesanan' })).toHaveCount(0);
    await checkScreen(page);
  });
});

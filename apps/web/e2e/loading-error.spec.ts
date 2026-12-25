import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { mockApi, ok, refused, uuid } from './mock-api';
import { merchantRoutes, mockApi as mockMerchantApi, storePath } from './support/merchant';

test.use({ serviceWorkers: 'block' });

const SLUG = 'lapak-bu-siti';

const PUBLIC_STORE = {
  id: uuid(1),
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

const PUBLIC_CATALOG = {
  categories: [{ id: uuid(10), name: 'Sayur & buah' }],
  items: [
    {
      id: uuid(101),
      name: 'Cabai Rawit Merah',
      categoryId: uuid(10),
      kind: 'timbang' as const,
      photoId: null,
      serviceDurationHours: null, priceDate: '2026-12-08',
      units: [{ id: uuid(201), name: 'kg', content: '1', isBase: true, price: 60_000, available: true, wholesale: null }],
    },
  ],
  nextCursor: null,
};

const ADMIN_USER = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

test.describe('loading and 5xx error states (UX-08)', () => {
  test('public store shows loading skeleton on slow API, then renders store catalog', async ({ page }) => {
    const gate = deferred();
    await mockApi(page, {
      [`GET /v1/stores/${SLUG}`]: async () => {
        await gate.promise;
        return ok(apiSchema.publicStore, PUBLIC_STORE);
      },
      [`GET /v1/stores/${SLUG}/products`]: () => ok(apiSchema.publicProductList, PUBLIC_CATALOG),
    });

    await page.goto(`/${SLUG}`);

    const loadingBlock = page.getByRole('status').filter({ hasText: 'Memuat halaman toko...' });
    await expect(loadingBlock).toBeVisible();
    await expect(loadingBlock).toHaveAttribute('aria-busy', 'true');

    gate.resolve();

    await expect(page.getByRole('heading', { level: 1, name: 'Lapak Bu Siti' })).toBeVisible();
    await expect(page.getByText('Cabai Rawit Merah')).toBeVisible();
    await expect(loadingBlock).toBeHidden();
  });

  test('public store shows 500 error message and recovers when "Coba lagi" is clicked', async ({ page }) => {
    let shouldFail = true;
    await mockApi(page, {
      [`GET /v1/stores/${SLUG}`]: () => (shouldFail
        ? refused(500, 'server_bermasalah', 'Server sedang bermasalah. Coba lagi sebentar lagi.')
        : ok(apiSchema.publicStore, PUBLIC_STORE)),
      [`GET /v1/stores/${SLUG}/products`]: () => ok(apiSchema.publicProductList, PUBLIC_CATALOG),
    });

    await page.goto(`/${SLUG}`);

    const alert = page.getByRole('alert').filter({ hasText: 'Gagal memuat' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Gagal memuat');
    await expect(alert).toContainText('Server sedang bermasalah');

    const retryButton = page.getByRole('button', { name: 'Coba lagi' });
    await expect(retryButton).toBeVisible();

    shouldFail = false;
    await retryButton.click();

    await expect(page.getByRole('heading', { level: 1, name: 'Lapak Bu Siti' })).toBeVisible();
    await expect(page.getByText('Cabai Rawit Merah')).toBeVisible();
    await expect(alert).toBeHidden();
  });

  test('merchant order board shows loading skeleton on slow API, then renders empty board', async ({ page }) => {
    const gate = deferred();
    await mockMerchantApi(page, merchantRoutes({
      [`GET ${storePath('/orders')}`]: async () => {
        await gate.promise;
        return { items: [], nextCursor: null };
      },
    }));

    await page.goto('/pedagang/pesanan');

    const loadingBlock = page.getByRole('status').filter({ hasText: 'Memuat pesanan…' });
    await expect(loadingBlock).toBeVisible();
    await expect(loadingBlock).toHaveAttribute('aria-busy', 'true');

    gate.resolve();

    await expect(page.getByText('Belum ada pesanan baru')).toBeVisible();
    await expect(loadingBlock).toBeHidden();
  });

  test('merchant order board shows 500 error and recovers on "Coba lagi"', async ({ page }) => {
    let shouldFail = true;
    await mockMerchantApi(page, merchantRoutes({
      [`GET ${storePath('/orders')}`]: () => (shouldFail
        ? { status: 500, body: { error: { code: 'server_bermasalah', message: 'Server sedang bermasalah. Coba lagi sebentar lagi.' } } }
        : { items: [], nextCursor: null }),
    }));

    await page.goto('/pedagang/pesanan');

    const alert = page.getByRole('alert').filter({ hasText: 'Gagal memuat' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Gagal memuat');

    const retryButton = page.getByRole('button', { name: 'Coba lagi' });
    await expect(retryButton).toBeVisible();

    shouldFail = false;
    await retryButton.click();

    await expect(page.getByText('Belum ada pesanan baru')).toBeVisible();
    await expect(alert).toBeHidden();
  });

  test('admin verification queue shows loading skeleton, then 500 error and recovers on "Coba lagi"', async ({ page }) => {
    const gate = deferred();
    let shouldFail = true;
    await mockApi(page, {
      'GET /v1/me': () => ok(apiSchema.meResponse, { user: ADMIN_USER, stores: [] }),
      'GET /v1/admin/totp': () => ok(apiSchema.totpState, { verified: true }),
      'GET /v1/admin/merchant-registrations': async () => {
        await gate.promise;
        return shouldFail
          ? refused(500, 'server_bermasalah', 'Server sedang bermasalah. Coba lagi sebentar lagi.')
          : ok(apiSchema.adminRegistrationList, { items: [], nextCursor: null });
      },
    });

    await page.goto('/admin/verifikasi');

    const loadingBlock = page.getByRole('status').filter({ hasText: 'Memuat pendaftaran…' });
    await expect(loadingBlock).toBeVisible();
    await expect(loadingBlock).toHaveAttribute('aria-busy', 'true');

    gate.resolve();

    const alert = page.getByRole('alert').filter({ hasText: 'Gagal memuat' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Gagal memuat');

    const retryButton = page.getByRole('button', { name: 'Coba lagi' });
    await expect(retryButton).toBeVisible();

    shouldFail = false;
    await retryButton.click();

    await expect(page.getByText('Belum ada pendaftaran di sini.')).toBeVisible();
    await expect(alert).toBeHidden();
  });
});

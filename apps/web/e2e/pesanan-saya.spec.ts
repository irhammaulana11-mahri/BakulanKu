import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkScreen } from './checks';
import { mockApi, ok, refused, uuid } from './mock-api';

const order = (n: number, code: string, status: 'baru' | 'selesai', createdAt: string) => ({
  orderId: uuid(n), trackingToken: `rahasia-${n}`, code, storeName: 'Lapak Bu Siti', storeSlug: 'lapak-bu-siti', status, total: 39_000, createdAt,
});

test.describe('Pesanan saya', () => {
  test('lists running and finished orders of a signed-in buyer, and a finished one offers "Pesan lagi"', async ({ page }) => {
    await mockApi(page, {
      'GET /v1/me/orders': () => ok(apiSchema.foundOrders, { orders: [order(1, 'BK-7K3M9Q', 'baru', '2026-12-27T01:00:00.000Z'), order(2, 'BK-2K3M9Q', 'selesai', '2026-12-20T01:00:00.000Z')] }),
    });
    await page.goto('/pesanan');
    await expect(page.getByRole('heading', { level: 1, name: 'Pesanan saya' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Sedang berjalan' })).toContainText('BK-7K3M9Q');
    await expect(page.getByRole('region', { name: 'Riwayat 30 hari terakhir' })).toContainText('BK-2K3M9Q');
    await expect(page.getByRole('link', { name: 'Pesan lagi' })).toHaveAttribute('href', '/lapak-bu-siti');
    await checkScreen(page);
  });

  test('offers the sign-in, and the way without signing in, to someone who is not signed in', async ({ page }) => {
    await mockApi(page, { 'GET /v1/me/orders': () => refused(401, 'perlu_masuk', 'Silakan masuk dulu.') });
    await page.goto('/pesanan');
    await expect(page.getByRole('link', { name: 'Masuk dengan WhatsApp' })).toHaveAttribute('href', '/masuk?next=/pesanan');
    await expect(page.getByRole('link', { name: 'Lacak tanpa masuk' })).toHaveAttribute('href', '/lacak');
    await checkScreen(page);
  });

  test('says so when there is no order', async ({ page }) => {
    await mockApi(page, { 'GET /v1/me/orders': () => ok(apiSchema.foundOrders, { orders: [] }) });
    await page.goto('/pesanan');
    await expect(page.getByText('Belum ada pesanan')).toBeVisible();
  });
});

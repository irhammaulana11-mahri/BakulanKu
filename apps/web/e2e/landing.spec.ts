import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, checkScreen, headingLevels, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused } from './mock-api';

test.use({ serviceWorkers: 'block' });

const markets = {
  'GET /v1/markets': () => ok(apiSchema.marketList, { items: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Pasar Legi', city: 'Solo' }] }),
  'GET /v1/plan-prices': () => ok(apiSchema.publicPlanPrices, {
    items: [
      { plan: 'pedagang', cycle: 'bulanan', amount: 29_000 },
      { plan: 'pedagang', cycle: 'tahunan', amount: null },
      { plan: 'juragan', cycle: 'bulanan', amount: 59_000 },
      { plan: 'juragan', cycle: 'tahunan', amount: null },
    ],
  }),
};

test('shows the sections in the order of PRD section 6, ending with the footer', async ({ page }) => {
  await mockApi(page, markets);
  await page.goto('/');
  const titles = await page.locator('h1, main h2').allTextContents();
  expect(titles).toEqual([
    'Terima pesanan online, uang lapak tercatat rapi',
    'Masalah di lapak, dan jalan keluarnya',
    '3 langkah mulai',
    'Fitur',
    'Harga',
    'Daftarkan lapak Anda',
    'Tanya jawab',
  ]);
  await expect(page.getByRole('navigation', { name: 'Informasi' })).toBeVisible();

  // Product Owner decision (8 Dec 2026): what is not built yet is shown as "Dalam Pengembangan", never as active (the block is hidden while the list is empty).
  const pricing = page.locator('#harga');
  await expect(pricing.getByRole('heading', { level: 3 })).toHaveText(['Pemula', 'Pedagang', 'Juragan']);
  await expect(pricing).toContainText('Laporan untung rugi');
  await expect(page.getByText('QRIS tercatat otomatis')).toHaveCount(0);

  const levels = await headingLevels(page);
  levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/landing-penuh-360.png`, fullPage: true });
  await page.screenshot({ path: `${SCREENSHOTS}/landing-atas-360.png` });
});

test('the features are grouped, cover the cashier, stock, team and stalls, and claim nothing that is not built', async ({ page }) => {
  await mockApi(page, markets);
  await page.goto('/');
  const features = page.locator('#fitur');
  await expect(features.getByRole('heading', { level: 3 })).toHaveText(['Pesanan online', 'Kasir dan uang', 'Stok dan modal', 'Tim dan banyak lapak']);
  await expect(features.getByRole('heading', { level: 4 })).toHaveText([
    'Link toko sendiri', 'Konfirmasi harga final', 'Kabar lewat WhatsApp', 'Bayar saat ambil atau di muka',
    'Kasir di lapak', 'Buku kas dan untung rugi', 'Bon pelanggan', 'Tutup shift kasir',
    'Barang dan stok', 'Kulakan dan modal', 'Resep dan bahan baku', 'Barang terlaris',
    'Karyawan dan absensi', 'Sampai 3 lapak', 'Pindah stok antar lapak',
  ]);
  // Rule 16: nothing the Product Owner has not approved as active, and no offline claim (laundry approved 26 Dec 2026).
  for (const claim of [/offline/i, /otomatis lewat/i, /transaksi tanpa internet/i]) await expect(features).not.toContainText(claim);
  await expect(page.locator('#tanya-jawab')).toContainText('jualan langsung di lapak');
});

test('"Daftar Gratis" opens the sign-up page, which has the form', async ({ page }) => {
  await mockApi(page, markets);
  await page.goto('/');
  await expect(page.getByLabel('Nama toko')).toHaveCount(0);
  await page.getByRole('main').getByRole('link', { name: 'Daftar Gratis' }).first().click();
  await expect(page).toHaveURL(/\/daftar$/);
  await expect(page.getByLabel('Nama toko')).toBeInViewport();
});

test('is readable without JavaScript, and the sign-up page does not submit by itself', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await page.goto(`${baseURL}/`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto(`${baseURL}/daftar`);
  await expect(page.getByRole('heading', { level: 1, name: 'Daftarkan lapak Anda' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lanjut ke foto lapak' })).toBeDisabled();
  await context.close();
});

test('the header menu of a wide screen has targets of 48px and no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await mockApi(page, markets);
  await page.goto('/');
  const sizes = await targetSizes(page, 'header');
  expect(sizes.map((s) => s.name)).toEqual(expect.arrayContaining(['a "Cara kerja"', 'a "Tanya jawab"', 'a "Daftar Gratis"']));
  expect(sizes.filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
  expect(await pageWidth(page)).toBeLessThanOrEqual(1024);
});

for (const [name, width, height] of [['desktop', 1440, 900], ['laptop', 1024, 768], ['tablet', 768, 1024]] as const) {
  test(`${name}: the plans are compared side by side, nothing scrolls sideways, and the targets are large`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page, markets);
    await page.goto('/');
    const table = page.getByRole('table', { name: /Perbandingan paket/ });
    await expect(table).toBeVisible();
    await expect(table.getByRole('columnheader', { name: /Juragan/ })).toBeVisible();
    await expect(table.getByRole('rowheader', { name: /Unduh laporan kas ke Excel/ })).toBeVisible();
    await expect(table.getByRole('rowheader', { name: /QRIS milik Anda/ })).toBeVisible();
    await expect(table.getByRole('row', { name: /Jumlah lapak/ })).toContainText('Sampai 3 lapak');
    // The phone cards give way to the table.
    await expect(page.locator('#harga').getByRole('heading', { level: 3, name: 'Pemula' })).toBeHidden();
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
    expect((await targetSizes(page, 'main')).filter((s) => s.height < 48)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/landing-${name}-${width}.png`, fullPage: true });
  });
}

test('desktop uses the wide layout: the hero text and the picture sit side by side', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, markets);
  await page.goto('/');
  const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
  const picture = await page.getByRole('region', { name: /Simulasi alur lapak/ }).boundingBox();
  expect(heading!.x + heading!.width).toBeLessThanOrEqual(picture!.x + 1);
  expect(heading!.width).toBeGreaterThan(450);
});

test('phone: the plans stay as cards and the table is hidden', async ({ page }) => {
  await mockApi(page, markets);
  await page.goto('/');
  await expect(page.getByRole('table', { name: /Perbandingan paket/ })).toBeHidden();
  await expect(page.locator('#harga').getByRole('heading', { level: 3, name: 'Juragan' })).toBeVisible();
  await expect(page.locator('#harga')).toContainText('QRIS milik Anda');
});

test.describe('plan prices from API', () => {
  test('shows admin-configured monthly and yearly prices and fetches once', async ({ page }) => {
    const calls = await mockApi(page, {
      ...markets,
      'GET /v1/plan-prices': () => ok(apiSchema.publicPlanPrices, {
        items: [
          { plan: 'pedagang', cycle: 'bulanan', amount: 35_000 },
          { plan: 'pedagang', cycle: 'tahunan', amount: 350_000 },
          { plan: 'juragan', cycle: 'bulanan', amount: 75_000 },
          { plan: 'juragan', cycle: 'tahunan', amount: null },
        ],
      }),
    });
    await page.goto('/');
    const pricing = page.locator('#harga');
    await expect(pricing).toContainText('Gratis');
    await expect(pricing).toContainText('selamanya');
    await expect(pricing).toContainText('Rp35.000');
    await expect(pricing).toContainText('atau Rp350.000 per tahun');
    await expect(pricing).toContainText('Rp75.000');
    expect(calls.filter((call) => call.key === 'GET /v1/plan-prices')).toHaveLength(1);
  });

  test('shows Gratis for 0 and Harga belum diumumkan for null', async ({ page }) => {
    await mockApi(page, {
      ...markets,
      'GET /v1/plan-prices': () => ok(apiSchema.publicPlanPrices, {
        items: [
          { plan: 'pedagang', cycle: 'bulanan', amount: 0 },
          { plan: 'pedagang', cycle: 'tahunan', amount: null },
          { plan: 'juragan', cycle: 'bulanan', amount: null },
          { plan: 'juragan', cycle: 'tahunan', amount: null },
        ],
      }),
    });
    await page.goto('/');
    const pricing = page.locator('#harga');
    await expect(pricing).toContainText('Harga belum diumumkan');
    await expect(pricing.getByText('Gratis').first()).toBeVisible();
  });

  test('falls back to Hubungi bantuan untuk harga when loading prices fails', async ({ page }) => {
    await mockApi(page, {
      ...markets,
      'GET /v1/plan-prices': () => refused(500, 'galat_server', 'Gagal memuat harga.'),
    });
    await page.goto('/');
    const pricing = page.locator('#harga');
    await expect(pricing).toContainText('Hubungi bantuan untuk harga');
    await expect(pricing).toContainText('Gratis');
  });
});

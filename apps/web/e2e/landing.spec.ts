import { chromium, expect, test, type Page, type TestInfo } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, checkScreen, headingLevels, pageWidth, targetSizes } from './checks';
import { mockApi, ok } from './mock-api';

test.use({ serviceWorkers: 'block' });

const markets = {
  'GET /v1/markets': () => ok(apiSchema.marketList, { items: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Pasar Legi', city: 'Solo' }] }),
};

test('shows the sections in the order of PRD section 6, ending with the footer', async ({ page }) => {
  await mockApi(page, markets);
  await page.goto('/');
  const titles = await page.locator('h1, main h2').allTextContents();
  expect(titles).toEqual([
    'Terima pesanan pasar, uang lapak tercatat rapi',
    'Masalah di lapak, dan jalan keluarnya',
    '3 langkah mulai',
    'Fitur',
    'Harga',
    'Daftarkan lapak Anda',
    'Tanya jawab',
  ]);
  await expect(page.getByRole('navigation', { name: 'Informasi' })).toBeVisible();

  // Product Owner decision (8 Dec 2026): what is not built yet is shown as "Dalam Pengembangan", never as active.
  const pricing = page.locator('#harga');
  await expect(pricing.getByRole('heading', { level: 3 })).toHaveText(['Pemula', 'Pedagang', 'Juragan', 'Dalam Pengembangan']);
  await expect(pricing).toContainText('Laporan untung rugi');
  await expect(page.getByText('QRIS tercatat otomatis')).toHaveCount(0);

  const levels = await headingLevels(page);
  levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
  await checkScreen(page);
  await page.screenshot({ path: `${SCREENSHOTS}/landing-penuh-360.png`, fullPage: true });
  await page.screenshot({ path: `${SCREENSHOTS}/landing-atas-360.png` });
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
  await expect(page.getByRole('button', { name: 'Kirim kode ke WhatsApp' })).toBeDisabled();
  await context.close();
});

// Acceptance of T08. Chrome DevTools "Fast 3G" network values plus a 4x slower CPU, empty cache.
// It runs in its own headless browser: a visible window that another window covers (the project runs the e2e headed)
// is a background tab, and Chrome reports no LCP for it ("NaN"), or a late one under load.
test('largest contentful paint stays under 2.5 s on fast 3G', async ({ baseURL }, testInfo) => {
  const browser = await chromium.launch({ headless: true });
  try {
    await measureLcp(await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } }), testInfo);
  } finally {
    await browser.close();
  }
});

async function measureLcp(page: Page, testInfo: TestInfo) {
  await mockApi(page, markets);
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.setCacheDisabled', { cacheDisabled: true });
  await session.send('Network.emulateNetworkConditions', {
    offline: false, latency: 562.5, downloadThroughput: (1.44 * 1_000_000) / 8, uploadThroughput: (675 * 1000) / 8,
  });
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) (window as unknown as { lcp: number }).lcp = entry.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  const lcp = await page.evaluate(() => (window as unknown as { lcp: number }).lcp);
  testInfo.annotations.push({ type: 'LCP', description: `${Math.round(lcp)} ms` });
  console.log(`Landing LCP on fast 3G: ${Math.round(lcp)} ms`);
  expect(lcp).toBeGreaterThan(0);
  expect(lcp).toBeLessThan(2500);
}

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
  const picture = await page.getByRole('region', { name: /Simulasi alur lapak pasar/ }).boundingBox();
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

test('"Dalam Pengembangan" spans the full content width, on a wide screen and on a phone', async ({ page }) => {
  await mockApi(page, markets);
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const block = await page.locator('#harga').getByRole('heading', { name: 'Dalam Pengembangan' }).locator('xpath=ancestor::div[contains(@class,"@container")]').boundingBox();
    const plans = width >= 768 ? page.locator('#harga table').locator('xpath=..') : page.locator('#harga .grid').first();
    const table = await plans.boundingBox();
    // Same left edge as the plans above it, and as wide as the plans (the table or the cards).
    expect(Math.abs(block!.x - table!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(block!.width - table!.width)).toBeLessThanOrEqual(1);
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  }
});

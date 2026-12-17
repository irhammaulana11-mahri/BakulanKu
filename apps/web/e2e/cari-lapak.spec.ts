/** Cari lapak: the box on the landing page leads to the search, which finds stalls by words and shows what a buyer needs. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkScreen } from './checks';
import { mockApi, ok } from './mock-api';

const item = {
  slug: 'sayur-bu-siti', name: 'Sayur Segar Bu Siti', stall: 'B-12', marketName: 'Pasar Baru', city: 'Bandung',
  latitude: null, longitude: null, isOpen: true,
  isAcceptingOrders: true, categories: ['Sayur & buah', 'Sembako & curah'],
  rating: { average: null, count: 0 },
  delivery: { enabled: false, radiusKm: null, fee: 0 },
};

test('the landing page box opens the search with the words typed, and a result opens the store', async ({ page }) => {
  const calls = await mockApi(page, {
    'GET /v1/markets': () => ok(apiSchema.marketList, { items: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Pasar Baru', city: 'Bandung' }] }),
    'GET /v1/search/stores': () => ok(apiSchema.storeSearchResult, { items: [item], nextCursor: null }),
  });
  await page.goto('/');
  await page.getByRole('searchbox', { name: /Cari lapak langganan/ }).fill('bu siti');
  await page.getByRole('button', { name: 'Cari lapak' }).first().click();
  await expect(page).toHaveURL(/\/cari\?q=bu\+siti|\/cari\?q=bu%20siti/);
  await page.getByRole('button', { name: 'Mode Daftar' }).click();
  const results = page.getByRole('list', { name: 'Hasil pencarian lapak' });
  await expect(results).toContainText('Sayur Segar Bu Siti');
  await expect(results).toContainText('Menerima pesanan online');
  await expect(results).toContainText('B-12');
  await checkScreen(page);
  expect(calls.some((c) => c.key === 'GET /v1/search/stores' && c.url.search.includes('bu'))).toBe(true);
  await results.getByRole('link', { name: /Sayur Segar Bu Siti/ }).click();
  await expect(page).toHaveURL(/\/sayur-bu-siti$/);
});

test('says plainly when nothing is found', async ({ page }) => {
  await mockApi(page, {
    'GET /v1/markets': () => ok(apiSchema.marketList, { items: [] }),
    'GET /v1/search/stores': () => ok(apiSchema.storeSearchResult, { items: [], nextCursor: null }),
  });
  await page.goto('/cari?q=tidak-ada');
  await expect(page.getByText('Lapak tidak ditemukan')).toBeVisible();
});

test('the map takes its tiles from MapTiler only, and the pins are styled under the strict CSP', async ({ page }) => {
  // OpenStreetMap's own tile server forbids exactly this use (a distributed production app) and already blocks it; see
  // apps/web/src/lib/map-tiles.ts. This needs NEXT_PUBLIC_MAPTILER_KEY set at `pnpm build` time, not just at runtime.
  const ONE_PIXEL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
  const requested: string[] = [];
  const violations: string[] = [];
  page.on('console', (message) => { if (/Content Security Policy/i.test(message.text())) violations.push(message.text()); });
  await page.route('https://api.maptiler.com/**', (route) => {
    requested.push(route.request().url());
    return route.fulfill({ contentType: 'image/png', body: ONE_PIXEL_PNG });
  });
  page.on('request', (request) => { if (/google|openstreetmap/.test(new URL(request.url()).hostname)) requested.push(request.url()); });
  await mockApi(page, {
    'GET /v1/markets': () => ok(apiSchema.marketList, { items: [] }),
    'GET /v1/search/stores': () => ok(apiSchema.storeSearchResult, { items: [{ ...item, latitude: -6.9175, longitude: 107.6191 }], nextCursor: null }),
  });
  // Refused at once: left to the browser, a visible window keeps asking and a headless one refuses.
  await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_ok, refused) => refused?.({} as GeolocationPositionError); });
  await page.goto('/cari');
  const ring = page.locator('.bk-pin__ring').first();
  await expect(ring).toBeVisible();
  // Inline style attributes are refused by the CSP, so these sizes can only come from the stylesheet.
  expect(await ring.evaluate((el) => getComputedStyle(el).width)).toBe('34px');
  await expect(page.locator('.bk-pin__label').first()).toHaveText('Sayur Segar Bu Siti');
  await expect.poll(() => requested.length).toBeGreaterThan(0);
  expect(requested.every((url) => url.startsWith('https://api.maptiler.com/'))).toBe(true);
  await expect(page.getByText('MapTiler').first()).toBeAttached();
  expect(violations).toEqual([]);
});

test('with the buyer\'s location the search starts at 2 km, and the slider widens it', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -6.917512, longitude: 107.619087 });
  const calls = await mockApi(page, {
    'GET /v1/markets': () => ok(apiSchema.marketList, { items: [] }),
    'GET /v1/search/stores': () => ok(apiSchema.storeSearchResult, { items: [], nextCursor: null }),
  });
  const searches = () => calls.filter((c) => c.key === 'GET /v1/search/stores').map((c) => c.url.searchParams);
  await page.goto('/cari');
  await expect(page.getByText('Belum ada lapak dalam 2 km.')).toBeVisible();
  // Never the whole list first, and the point is rounded to about 100 m before it leaves the phone.
  expect(searches().map((p) => [p.get('latitude'), p.get('longitude'), p.get('radiusKm')])).toEqual([['-6.918', '107.619', '2']]);
  // A thumb-sized control (48px).
  expect((await page.getByRole('slider', { name: 'Jarak pencarian' }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await page.screenshot({ path: '/tmp/claude-1000/s/516334498366/scratchpad/peta.png' });
  await page.getByRole('slider', { name: 'Jarak pencarian' }).fill('2');
  await expect(page.getByText('Belum ada lapak dalam 8 km.')).toBeVisible();
  expect(searches().at(-1)!.get('radiusKm')).toBe('8');

  // A typed word looks everywhere.
  await page.getByRole('searchbox').fill('bu siti');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByRole('slider', { name: 'Jarak pencarian' })).toBeHidden();
  await expect.poll(() => searches().at(-1)!.get('q')).toBe('bu siti');
  expect(searches().at(-1)!.has('radiusKm')).toBe(false);
});

test('a location question nobody answers is explained, and the stalls still load', async ({ page }) => {
  await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = () => {}; });
  const calls = await mockApi(page, {
    'GET /v1/markets': () => ok(apiSchema.marketList, { items: [] }),
    'GET /v1/search/stores': () => ok(apiSchema.storeSearchResult, { items: [item], nextCursor: null }),
  });
  await page.goto('/cari');
  await expect(page.getByText('Mencari lokasi Anda…')).toBeVisible();
  expect(calls.some((c) => c.key === 'GET /v1/search/stores')).toBe(false);
  await expect(page.getByRole('button', { name: '1 lapak' })).toBeVisible({ timeout: 12_000 });
  expect(calls.find((c) => c.key === 'GET /v1/search/stores')!.url.searchParams.has('radiusKm')).toBe(false);
});

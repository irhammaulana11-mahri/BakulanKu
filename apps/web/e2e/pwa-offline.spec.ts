/**
 * The service worker is only an offline fallback (W-11a). Without a connection a page that needs the network is replaced by
 * the "Tidak ada sinyal" page; nothing else is kept, so no order, price or cash entry can ever be read from the cache.
 */
import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

test('shows the offline page, styled, when a page is opened without a connection', async ({ page, context }) => {
  await page.goto('/contoh-ui');
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The worker takes control of this page on its first activation (clients.claim).
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.goto('/masuk').catch(() => undefined);
  await expect(page.getByText('Halaman ini butuh internet. Periksa sinyal Anda, lalu buka lagi.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tidak ada sinyal' })).toHaveCount(1);
  // "Coba lagi" works without JavaScript: it is a link to the address already open, so it reloads the page the user wanted.
  await expect(page.getByRole('link', { name: 'Coba lagi' })).toHaveAttribute('href', '');
  expect((await page.getByRole('link', { name: 'Coba lagi' }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // Styled: the stylesheet of that page came from the cache too (max-w-md = 28rem).
  const width = await page.locator('main').evaluate((el) => getComputedStyle(el).maxWidth);
  expect(width).toBe('448px');
  // Back online, one tap on "Coba lagi" brings the real page back.
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Coba lagi' }).click();
  await expect(page).toHaveURL(/\/masuk$/);
  await expect(page.getByText('Halaman ini butuh internet')).toHaveCount(0);
});

test('keeps only the offline page and its stylesheets, never a page of the app or an API answer', async ({ page }) => {
  await page.goto('/contoh-ui');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const kept = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls: string[] = [];
    for (const name of names) for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
    return { names, urls };
  });
  expect(kept.names).toEqual(['bakulanku-offline-v2']);
  expect(kept.urls).toContain('/offline');
  // The page is kept with its stylesheet, so it looks right with no connection even when the browser's own cache is empty.
  expect(kept.urls.some((url) => url.endsWith('.css'))).toBe(true);
  for (const url of kept.urls) expect(url === '/offline' || /^\/_next\/static\/.+\.css$/.test(url)).toBe(true);
});

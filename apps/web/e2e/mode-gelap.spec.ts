/** Dark mode: text must stay readable on what sits behind it (WCAG AA, 4.5:1). Light colours on a light box went unnoticed before. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test, type Locator } from '@playwright/test';
import { mockApi, ok } from './mock-api';

test.use({ serviceWorkers: 'block', colorScheme: 'dark' });

/** Contrast of an element's text colour against its own background colour, both resolved to plain RGB by the browser. */
async function contrast(element: Locator, background: Locator = element) {
  const [text, back] = await Promise.all([
    element.evaluate((el) => getComputedStyle(el).color),
    background.evaluate((el) => getComputedStyle(el).backgroundColor),
  ]);
  const rgb = (css: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d')!;
    context.fillStyle = css;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  return element.page().evaluate(([a, b, source]) => {
    const toRgb = new Function(`return (${source})`)() as (css: string) => number[];
    const light = (c: number[]) => {
      const [r, g, bl] = c.map((v) => { const s = v! / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
    };
    const [hi, lo] = [light(toRgb(a!)), light(toRgb(b!))].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  }, [text, back, rgb.toString()] as const);
}

test('the name of the admin sign-in page can be read on its dark panel', async ({ page }) => {
  await mockApi(page, {});
  await page.goto('/admin/masuk');
  await expect(page.locator('html')).toHaveClass(/dark/);
  const panel = page.locator('aside');
  for (const part of ['Bakulan', 'Ku']) {
    const word = panel.getByText(part, { exact: true }).first();
    expect(await contrast(word, panel), `"${part}" on the panel`).toBeGreaterThanOrEqual(4.5);
  }
});

test('the name under a stall pin on the map can be read', async ({ page }) => {
  await mockApi(page, {
    'GET /v1/markets': () => ok(apiSchema.marketList, { items: [] }),
    'GET /v1/search/stores': () => ok(apiSchema.storeSearchResult, {
      items: [{
        slug: 'sayur-bu-siti', name: 'Sayur Segar Bu Siti', stall: null, marketName: null, city: null,
        latitude: -6.9175, longitude: 107.6191, isOpen: true, isAcceptingOrders: true, categories: [],
        rating: { average: null, count: 0 }, delivery: { enabled: false, radiusKm: null, fee: 0 },
      }],
      nextCursor: null,
    }),
  });
  await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_ok, refused) => refused?.({} as GeolocationPositionError); });
  await page.goto('/cari');
  const label = page.locator('.bk-pin__label').first();
  await expect(label).toHaveText('Sayur Segar Bu Siti');
  expect(await contrast(label)).toBeGreaterThanOrEqual(4.5);
});

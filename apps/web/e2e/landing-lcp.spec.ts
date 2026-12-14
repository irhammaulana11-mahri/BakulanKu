import { chromium, expect, test, type Browser } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { mockApi, ok } from './mock-api';

/**
 * Acceptance of T08: the landing page paints its largest content within 2.5 s on Chrome DevTools "Fast 3G"
 * (latency 562.5 ms, 1.44 Mbit/s down, 675 kbit/s up) with a 4x slower CPU and an empty cache.
 *
 * Why this is its own file and its own Playwright project (see playwright.config.ts): the 4x CPU slowdown makes the number
 * depend on how busy the machine is. Run beside the other workers it reached 2.8 to 3.1 s on a loaded laptop, and
 * the same code gave 1.7 s alone. The project `lcp` therefore starts only after every other test has finished.
 *
 * Load can only add time, never remove it, so a run under the budget is real proof. A real regression is slow in every run.
 * Hence up to ATTEMPTS fresh browsers, stopping at the first one under the budget, and all numbers are shown on failure.
 */
const BUDGET_MS = 2500;
const ATTEMPTS = 3;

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

// Its own headless browser: a visible window that another window covers (the project runs the e2e headed) is a
// background tab, and Chrome reports no LCP for it ("NaN"), or a late one.
async function measureLcp(browser: Browser, baseURL: string): Promise<number> {
  const page = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } });
  try {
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
    return await page.evaluate(() => (window as unknown as { lcp: number }).lcp);
  } finally {
    await page.close();
  }
}

test('largest contentful paint stays under 2.5 s on fast 3G', async ({ baseURL }, testInfo) => {
  const browser = await chromium.launch({ headless: true });
  const runs: number[] = [];
  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const lcp = await measureLcp(browser, baseURL!);
      expect(lcp, 'Chrome reported no LCP').toBeGreaterThan(0);
      runs.push(Math.round(lcp));
      if (lcp < BUDGET_MS) break;
    }
  } finally {
    await browser.close();
  }
  const description = `${runs.join(' ms, ')} ms (budget ${BUDGET_MS} ms)`;
  testInfo.annotations.push({ type: 'LCP', description });
  console.log(`Landing LCP on fast 3G: ${description}`);
  expect(Math.min(...runs), `every run was over the budget: ${description}`).toBeLessThan(BUDGET_MS);
});

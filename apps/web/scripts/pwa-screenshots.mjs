/* global console, process, URL */
// Takes the screenshots listed in the web app manifest (public/icons/screenshots) from a running production build.
// Usage: pnpm --filter @bakulanku/web build && pnpm --filter @bakulanku/web exec next start -p 3160   (API on :4000)
//        BASE_URL=http://localhost:3160 pnpm --filter @bakulanku/web exec node scripts/pwa-screenshots.mjs
// Re-run it when the landing page changes visibly, and keep the sizes in src/app/manifest.ts in step.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:3160';
const out = new URL('../public/icons/screenshots/', import.meta.url).pathname;
const channel = existsSync(chromium.executablePath()) ? undefined : 'chrome';

const shots = [
  { file: 'beranda-hp.png', viewport: { width: 360, height: 780 }, scale: 2, mobile: true },
  { file: 'beranda-lebar.png', viewport: { width: 1280, height: 720 }, scale: 1, mobile: false },
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel });
for (const shot of shots) {
  const context = await browser.newContext({
    viewport: shot.viewport, deviceScaleFactor: shot.scale, isMobile: shot.mobile, hasTouch: shot.mobile,
    locale: 'id-ID', serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${out}${shot.file}` });
  await context.close();
  console.log('wrote', shot.file);
}
await browser.close();

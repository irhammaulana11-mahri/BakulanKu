/**
 * T27: whole journeys through the real API, database and worker. Needs PostgreSQL and Redis
 * (TEST_DATABASE_URL, TEST_REDIS_URL) and a production build; port 4000 must be free.
 */
import { existsSync } from 'node:fs';
import { chromium, defineConfig } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_PHONE, ADMIN_TOTP_KEY, OUTBOX } from './e2e-full/environment';

const port = Number(process.env.E2E_FULL_PORT ?? 3200);
const redis = new URL(process.env.TEST_REDIS_URL ?? 'redis://localhost:6379');
// A Redis database of its own: it is emptied at the start of every run.
redis.pathname = '/15';
const channel = process.env.CI || existsSync(chromium.executablePath()) ? undefined : 'chrome';

export default defineConfig({
  testDir: './e2e-full',
  // Next to the other browser report, so CI uploads it. Only made-up people ever appear in it.
  outputDir: 'playwright-report/full',
  forbidOnly: Boolean(process.env.CI),
  // One story told in order against one database.
  workers: 1,
  // Slowed-down runs take much longer than normal ones.
  timeout: process.env.E2E_SLOWMO ? 600_000 : 90_000,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    channel,
    // To watch a run: `--headed` shows the browser, E2E_SLOWMO=500 pauses that many milliseconds between actions.
    launchOptions: { slowMo: Number(process.env.E2E_SLOWMO ?? 0) },
  },
  webServer: [
    {
      command: 'pnpm --filter @bakulanku/api exec tsx test/e2e-stack.ts',
      url: 'http://localhost:4000/health',
      env: {
        REDIS_URL: redis.href, WA_OUTBOX_PATH: OUTBOX, E2E_ADMIN_PHONE: ADMIN_PHONE, E2E_ADMIN_TOTP_KEY: ADMIN_TOTP_KEY, E2E_ADMIN_EMAIL: ADMIN_EMAIL, E2E_ADMIN_PASSWORD: ADMIN_PASSWORD,
        API_PORT: '4000', PUBLIC_WEB_URL: `http://localhost:${port}`,
      },
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
      timeout: 90_000,
    },
    {
      // The build sends /api to localhost:4000 (next.config.ts).
      command: `pnpm exec next start -p ${port}`,
      url: `http://localhost:${port}/masuk`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});

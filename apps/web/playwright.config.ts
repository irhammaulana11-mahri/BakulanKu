import { existsSync } from 'node:fs';
import { chromium, defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 3100);

// CI installs the matching browser (`playwright install chromium`). Locally, fall back to the
// installed Google Chrome instead of downloading one.
const channel = process.env.CI || existsSync(chromium.executablePath()) ? undefined : 'chrome';

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    // A cheap Android phone: 360px wide.
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'id-ID',
    channel,
    trace: 'retain-on-failure',
  },
  // `lcp` is a timing test with a 4x CPU slowdown, so it runs alone, after everything else (see e2e/landing-lcp.spec.ts).
  projects: [
    { name: 'main', testIgnore: /landing-lcp\.spec\.ts/ },
    { name: 'lcp', testMatch: /landing-lcp\.spec\.ts/, dependencies: ['main'] },
  ],
  // Runs the production build; run `pnpm build` first.
  webServer: {
    command: `pnpm exec next start -p ${port}`,
    url: `http://localhost:${port}/contoh-ui`,
    env: { UI_PREVIEW: '1' },
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});

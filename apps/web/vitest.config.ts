import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // Browser tests in e2e/ run with Playwright (`pnpm test:e2e`), not Vitest.
  test: { include: ['test/**/*.test.ts'] },
});

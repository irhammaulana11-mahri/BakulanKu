import { defineConfig } from 'vitest/config';

// Same as packages/db and apps/api: these tests create a database and run every migration in `beforeAll`,
// which is slow when turbo runs the database, API and worker suites at the same time.
export default defineConfig({ test: { testTimeout: 20_000, hookTimeout: 60_000 } });

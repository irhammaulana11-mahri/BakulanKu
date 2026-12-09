import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { createDb } from '../src/client';
import { runMigrations } from '../src/migrate';

const envFile = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';

/**
 * `pool.end()` resolves before the server has closed the sockets. Dropping with force at that
 * moment terminates them, which surfaces as an unhandled error and fails an otherwise green run.
 */
export async function waitForDisconnect(admin: pg.Client, database: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const { rows } = await admin.query('select 1 from pg_stat_activity where datname = $1 limit 1', [database]);
    if (rows.length === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/**
 * The group role the worker's own functions are granted to (W-07d stage 3x-0). Roles belong to the whole cluster, not to one
 * database, so it is made once and every test database finds it; a second try, even at the same moment, does nothing.
 */
export async function ensureWorkerRoles(admin: pg.Client) {
  await admin.query(`do $$ begin
    begin create role bakulanku_worker_fn nologin; exception when duplicate_object or unique_violation then null; end;
  end $$`);
}

/** A throwaway migrated database with an owner connection and a restricted app connection. */
export async function createTestDatabase(options: { migrationsFolder?: string } = {}) {
  const suffix = randomBytes(6).toString('hex');
  const name = `bk_test_${suffix}`;
  const role = `bk_app_${suffix}`;
  const workerRole = `bk_worker_${suffix}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await ensureWorkerRoles(admin);

  const ownerUrl = new URL(ADMIN_URL);
  ownerUrl.pathname = `/${name}`;
  await runMigrations(ownerUrl.href, { migrationsFolder: options.migrationsFolder });
  await admin.query(`create role ${role} login password 'test' in role bakulanku_app`);
  // The worker's login: the API's rights plus the group that may run the worker-only functions.
  await admin.query(`create role ${workerRole} login password 'test' in role bakulanku_app, bakulanku_worker_fn`);

  const appUrl = new URL(ownerUrl);
  appUrl.username = role;
  appUrl.password = 'test';
  const workerUrl = new URL(ownerUrl);
  workerUrl.username = workerRole;
  workerUrl.password = 'test';
  const owner = createDb(ownerUrl.href);
  const app = createDb(appUrl.href);
  const worker = createDb(workerUrl.href);

  return {
    ownerUrl: ownerUrl.href,
    owner,
    app,
    worker,
    async drop() {
      await Promise.all([owner.pool.end(), app.pool.end(), worker.pool.end()]);
      await waitForDisconnect(admin, name);
      await admin.query(`drop database ${name} with (force)`);
      await admin.query(`drop role ${role}`);
      await admin.query(`drop role ${workerRole}`);
      await admin.end();
    },
  };
}
export type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

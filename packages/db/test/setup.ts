import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { createDb } from '../src/client';
import { runMigrations } from '../src/migrate';

const envFile = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';

/** A throwaway migrated database with an owner connection and a restricted app connection. */
export async function createTestDatabase(options: { migrationsFolder?: string } = {}) {
  const suffix = randomBytes(6).toString('hex');
  const name = `bk_test_${suffix}`;
  const role = `bk_app_${suffix}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);

  const ownerUrl = new URL(ADMIN_URL);
  ownerUrl.pathname = `/${name}`;
  await runMigrations(ownerUrl.href, { migrationsFolder: options.migrationsFolder });
  await admin.query(`create role ${role} login password 'test' in role bakulanku_app`);

  const appUrl = new URL(ownerUrl);
  appUrl.username = role;
  appUrl.password = 'test';
  const owner = createDb(ownerUrl.href);
  const app = createDb(appUrl.href);

  return {
    ownerUrl: ownerUrl.href,
    owner,
    app,
    async drop() {
      await Promise.all([owner.pool.end(), app.pool.end()]);
      await admin.query(`drop database ${name} with (force)`);
      await admin.query(`drop role ${role}`);
      await admin.end();
    },
  };
}
export type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;

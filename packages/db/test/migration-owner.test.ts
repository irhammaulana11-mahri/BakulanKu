/** T29: on the server the tables belong to a role that is neither superuser nor allowed to create roles. */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/migrate';
import { createTestDatabase, waitForDisconnect, type TestDatabase } from './setup';

let t: TestDatabase;
// Makes sure the shared application role exists, as deploy/roles.sql does before the first migration.
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => t?.drop());

describe('migrating as a plain owner', () => {
  it('applies every migration', async () => {
    const name = `bk_owner_${randomBytes(6).toString('hex')}`;
    const admin = new pg.Client({ connectionString: t.ownerUrl });
    await admin.connect();
    await admin.query(`create role ${name} login password 'test' nocreaterole`);
    await admin.query(`create database ${name} owner ${name}`);
    const url = new URL(t.ownerUrl);
    url.pathname = `/${name}`;
    url.username = name;
    url.password = 'test';
    try {
      await expect(runMigrations(url.href)).resolves.toBeUndefined();
    } finally {
      await waitForDisconnect(admin, name);
      await admin.query(`drop database ${name} with (force)`);
      await admin.query(`drop role ${name}`);
      await admin.end();
    }
  });
});

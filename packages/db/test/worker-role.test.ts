/**
 * W-07d stage 3x-0: the worker logs in as its own role. A function made only for the worker (it reads data across stores,
 * like the phone numbers of owners with an unpaid invoice) can be run by the worker and not by the API, even though both
 * belong to the group `bakulanku_app`. This test builds that pattern the way the later migrations will.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertRestrictedRole, createDb } from '../src/client';
import { withContext } from '../src/context';
import { createTestDatabase, ensureWorkerRoles, type TestDatabase } from './setup';

let t: TestDatabase;
let admin: pg.Client;
let workerLogin: string;
let worker: ReturnType<typeof createDb>;

beforeAll(async () => {
  t = await createTestDatabase();
  admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres' });
  await admin.connect();
  await ensureWorkerRoles(admin);
  workerLogin = `bk_worker_${randomBytes(6).toString('hex')}`;
  await admin.query(`create role ${workerLogin} login password 'test' in role bakulanku_app, bakulanku_worker_fn`);
  // What a migration for the worker does: a narrow SECURITY DEFINER function, only the worker group may run it.
  await t.owner.pool.query(`
    create function tes_khusus_pekerja() returns int language sql security definer set search_path = public, pg_temp
      as $$ select count(*)::int from pengguna $$;
    revoke all on function tes_khusus_pekerja() from public;
    grant execute on function tes_khusus_pekerja() to bakulanku_worker_fn;`);
  const url = new URL(t.ownerUrl);
  url.username = workerLogin;
  url.password = 'test';
  worker = createDb(url.href);
});
afterAll(async () => {
  await worker?.pool.end();
  await t?.drop();
  await admin?.query(`drop role if exists ${workerLogin}`);
  await admin?.end();
});

const call = (pool: pg.Pool) => pool.query<{ n: number }>('select tes_khusus_pekerja() as n').then((r) => r.rows[0]!.n);

describe('a function for the worker only', () => {
  it('can be run by the worker login', async () => {
    expect(typeof (await call(worker.pool))).toBe('number');
  });

  it('is refused to the API login, although it is in the same group bakulanku_app', async () => {
    await expect(call(t.app.pool)).rejects.toThrow(/permission denied for function tes_khusus_pekerja/);
  });

  it('is refused to anyone else (PUBLIC has no right to it)', async () => {
    const stranger = `bk_stranger_${randomBytes(6).toString('hex')}`;
    await admin.query(`create role ${stranger} login password 'test'`);
    try {
      const url = new URL(t.ownerUrl);
      url.username = stranger;
      url.password = 'test';
      const outsider = createDb(url.href);
      await expect(call(outsider.pool)).rejects.toThrow(/permission denied/);
      await outsider.pool.end();
    } finally {
      await admin.query(`drop role ${stranger}`);
    }
  });
});

describe('the worker login is still a restricted application role', () => {
  it('passes the check the worker makes at start, and is not the owner of the tables', async () => {
    await expect(assertRestrictedRole(worker.pool)).resolves.toBeUndefined();
  });

  it('does everything the group allows, under row-level security, and nothing across stores without a context', async () => {
    // With no context the worker sees no rows of the stores, exactly like the API: its extra right is the function, not the tables.
    const rows = await withContext(worker.db, {}, (tx) => tx.execute('select 1 from toko'));
    expect(rows.rows).toHaveLength(0);
  });

  it('cannot create objects or change the tables', async () => {
    await expect(worker.pool.query('create table gelap (id int)')).rejects.toThrow(/permission denied/);
    await expect(worker.pool.query('update audit_log set aksi = aksi')).rejects.toThrow(/permission denied/);
  });
});

describe('ensureWorkerRoles', () => {
  it('can run again and at the same moment from two connections without error', async () => {
    const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';
    const clients = [new pg.Client({ connectionString: url }), new pg.Client({ connectionString: url })];
    await Promise.all(clients.map((c) => c.connect()));
    try {
      const results = await Promise.all(clients.map((c) => ensureWorkerRoles(c).catch((e: Error) => e)));
      expect(results.filter((r) => r instanceof Error)).toEqual([]);
    } finally {
      await Promise.all(clients.map((c) => c.end()));
    }
    const { rows } = await admin.query("select rolname from pg_roles where rolname = 'bakulanku_worker_fn'");
    expect(rows).toHaveLength(1);
  });
});

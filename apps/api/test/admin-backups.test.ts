/**
 * The admin's backup menu. It shows the history the server scripts write (daily, before a migration, on request) and lets an admin
 * ask for one more. It never hands out the dump itself: that file holds every store's data, so it leaves the server only by hand.
 */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const URL = '/v1/admin/backups';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const cookies: Record<string, string> = {};
const clock = { now: new Date('2026-12-15T05:00:00Z') };
let ip = 0;

const cookieFor = async (userId: string) => `__Host-bk_session=${(await createSession(t.app.db, userId, clock.now)).token}`;
const call = (method: 'GET' | 'POST', cookie?: string) =>
  app.inject({ method, url: URL, headers: { origin: WEB, ...(cookie ? { cookie } : {}) }, remoteAddress: `10.8.0.${(++ip % 200) + 1}` });
const reset = () => t.owner.db.execute(sql`delete from cadangan_database`);
const record = (values: Partial<typeof s.databaseBackups.$inferInsert>) =>
  t.owner.db.insert(s.databaseBackups).values({ kind: 'harian', status: 'berhasil', ...values });

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp, now: () => clock.now }, allowedOrigins: [WEB] });
  await app.ready();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  const store = await createStoreWithData(t.owner.db, 'lapak', market!.id);
  cookies.admin = await proveAdmin(t, await cookieFor((await createUser(t.owner.db, 'Admin', true)).id), clock.now);
  cookies.owner = await cookieFor(store.owner.id);
});
afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });

describe('who may see and ask for backups', () => {
  it('is for a platform admin only', async () => {
    for (const cookie of [undefined, cookies.owner]) {
      expect((await call('GET', cookie)).statusCode).toBe(cookie ? 403 : 401);
      expect((await call('POST', cookie)).statusCode).toBe(cookie ? 403 : 401);
    }
  });

  it('keeps the rows away from a store owner at the database as well', async () => {
    await reset();
    await record({});
    const seen = await t.app.db.execute(sql`select count(*)::int as n from cadangan_database`).catch(() => ({ rows: [{ n: 0 }] }));
    expect(seen.rows[0]).toMatchObject({ n: 0 });
  });
});

describe('the history', () => {
  it('is newest first, with the size, the kind and the result, and says when the last good one was', async () => {
    await reset();
    await record({ requestedAt: new Date('2026-12-13T18:30:00Z'), startedAt: new Date('2026-12-13T18:30:00Z'), finishedAt: new Date('2026-12-13T18:31:00Z'), sizeBytes: 5_000_000, fileName: 'bakulanku-20261214-013000.dump' });
    await record({ kind: 'manual', status: 'gagal', requestedAt: new Date('2026-12-14T10:00:00Z'), startedAt: new Date('2026-12-14T10:00:00Z'), finishedAt: new Date('2026-12-14T10:00:05Z'), error: 'disk penuh' });
    const res = await call('GET', cookies.admin);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.items.map((i: { status: string }) => i.status)).toEqual(['gagal', 'berhasil']);
    expect(body.items[1]).toMatchObject({ kind: 'harian', sizeBytes: 5_000_000, fileName: 'bakulanku-20261214-013000.dump' });
    expect(body.lastSuccessAt).toBe('2026-12-13T18:31:00.000Z');
    expect(body.items[0].error).toBe('disk penuh');
  });

  it('warns when there is no good backup in the last 36 hours, and when there has never been one', async () => {
    await reset();
    expect((await call('GET', cookies.admin)).json()).toMatchObject({ lastSuccessAt: null, stale: true, items: [] });
    await record({ requestedAt: new Date('2026-12-13T01:30:00Z'), finishedAt: new Date('2026-12-13T01:31:00Z') });
    expect((await call('GET', cookies.admin)).json().stale).toBe(true);
    await record({ requestedAt: new Date('2026-12-15T01:30:00Z'), finishedAt: new Date('2026-12-15T01:31:00Z') });
    expect((await call('GET', cookies.admin)).json().stale).toBe(false);
  });

  it('does not offer the dump file for download, nor its path', async () => {
    await reset();
    await record({ fileName: 'bakulanku-20261214-013000.dump', finishedAt: new Date('2026-12-14T18:31:00Z') });
    const body = JSON.stringify((await call('GET', cookies.admin)).json());
    expect(body).not.toMatch(/\/srv\/|download|url/i);
  });
});

describe('asking for one more', () => {
  it('records the request for the server to carry out, and audits who asked', async () => {
    await reset();
    const res = await call('POST', cookies.admin);
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ kind: 'manual', status: 'diminta', fileName: null, error: null });
    const [row] = await t.owner.db.select().from(s.databaseBackups);
    expect(row).toMatchObject({ kind: 'manual', status: 'diminta' });
    expect(row!.requestedBy).not.toBeNull();
    const audit = (await t.owner.db.select().from(s.auditLogs)).filter((a) => a.action === 'cadangan.diminta');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ category: 'pengaturan', result: 'berhasil', actorRole: 'admin_platform' });
  });

  it('refuses a second request while one is waiting or running, and audits the refusal', async () => {
    await reset();
    expect((await call('POST', cookies.admin)).statusCode).toBe(201);
    const again = await call('POST', cookies.admin);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('cadangan_berjalan');
    await t.owner.db.execute(sql`update cadangan_database set status = 'berjalan'`);
    expect((await call('POST', cookies.admin)).statusCode).toBe(409);
    const refused = (await t.owner.db.select().from(s.auditLogs)).filter((a) => a.action === 'cadangan.diminta' && a.result === 'ditolak');
    expect(refused.length).toBeGreaterThanOrEqual(2);
    await t.owner.db.execute(sql`update cadangan_database set status = 'berhasil', selesai_pada = now()`);
    expect((await call('POST', cookies.admin)).statusCode).toBe(201);
  });

  it('is not something the app role can fake as done: it can only add a request in the "diminta" state', async () => {
    await reset();
    await expect(t.app.db.execute(sql`insert into cadangan_database (jenis, status) values ('manual', 'berhasil')`)).rejects.toThrow();
  });
});

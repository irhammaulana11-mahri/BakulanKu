/** One live session for an admin and for an employee; the owner and the buyer keep as many as they sign in on. */
import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createSession, hashSessionToken, SESSION_COOKIE } from '../src/session';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
let marketId: string;
let ip = 0;
const who: Record<string, string> = {};

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp }, allowedOrigins: [WEB] });
  await app.ready();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
  who.admin = (await createUser(t.owner.db, 'Admin', true)).id;
  who.pembeli = (await createUser(t.owner.db, 'Pembeli')).id;
  who.pemilik = (await createStoreWithData(t.owner.db, 'satu-a', marketId)).owner.id;
  const b = await createStoreWithData(t.owner.db, 'satu-b', marketId);
  who.karyawan = (await createUser(t.owner.db, 'Karyawan')).id;
  await t.owner.db.insert(s.memberships).values({ userId: who.karyawan, storeId: b.storeId, role: 'karyawan' });
  // An owner who is also an employee at another store: the stricter policy, so one session.
  who.both = (await createStoreWithData(t.owner.db, 'satu-c', marketId)).owner.id;
  await t.owner.db.insert(s.memberships).values({ userId: who.both, storeId: b.storeId, role: 'karyawan' });
});
afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });

const rowsOf = (userId: string) => t.owner.db.select().from(s.sessions).where(eq(s.sessions.userId, userId));
const liveOf = (userId: string) => t.owner.db.select().from(s.sessions)
  .where(and(eq(s.sessions.userId, userId), isNull(s.sessions.revokedAt)));
const get = (token: string) => app.inject({ method: 'GET', url: '/v1/me', headers: { cookie: `${SESSION_COOKIE}=${token}` }, remoteAddress: `10.30.0.${++ip}` });

describe('signing in again', () => {
  it.each([['karyawan'], ['admin'], ['both']])('%s: the first session ends with the reason "perangkat_baru", and only one stays live', async (name) => {
    const first = await createSession(t.app.db, who[name]!, new Date());
    const second = await createSession(t.app.db, who[name]!, new Date());
    const live = await liveOf(who[name]!);
    expect(live.map((row) => row.tokenHash)).toEqual([hashSessionToken(second.token)]);
    const ended = (await rowsOf(who[name]!)).find((row) => row.tokenHash === hashSessionToken(first.token))!;
    expect(ended.revokedAt).not.toBeNull();
    expect(ended.revokedReason).toBe('perangkat_baru');
    expect((await get(first.token)).statusCode).toBe(401);
    expect((await get(second.token)).statusCode).toBe(200);
  });

  it.each([['pemilik'], ['pembeli']])('%s: both sessions stay live', async (name) => {
    const first = await createSession(t.app.db, who[name]!, new Date());
    const second = await createSession(t.app.db, who[name]!, new Date());
    const live = (await liveOf(who[name]!)).map((row) => row.tokenHash);
    expect(live).toEqual(expect.arrayContaining([hashSessionToken(first.token), hashSessionToken(second.token)]));
    expect((await get(first.token)).statusCode).toBe(200);
  });

  it('two sign-ins at the same moment leave exactly one live session', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => createSession(t.app.db, who.karyawan!, new Date())));
    const live = await liveOf(who.karyawan!);
    expect(live).toHaveLength(1);
    expect(results.map((res) => hashSessionToken(res.token))).toContain(live[0]!.tokenHash);
  });

  it('leaves alone a session that already ended or expired, and keeps its first reason', async () => {
    const gone = await createSession(t.app.db, who.admin!, new Date());
    const lapsed = await createSession(t.app.db, who.admin!, new Date());
    await t.owner.db.update(s.sessions).set({ revokedAt: new Date(), revokedReason: 'keluar' }).where(eq(s.sessions.tokenHash, hashSessionToken(gone.token)));
    await t.owner.db.update(s.sessions).set({ expiresAt: new Date(Date.now() - 60_000), revokedAt: null }).where(eq(s.sessions.tokenHash, hashSessionToken(lapsed.token)));
    await createSession(t.app.db, who.admin!, new Date());
    const rows = await rowsOf(who.admin!);
    expect(rows.find((row) => row.tokenHash === hashSessionToken(gone.token))!.revokedReason).toBe('keluar');
    expect(rows.find((row) => row.tokenHash === hashSessionToken(lapsed.token))!.revokedAt).toBeNull();
  });

  it('does not touch the sessions of another person', async () => {
    const other = await createSession(t.app.db, who.pemilik!, new Date());
    await createSession(t.app.db, who.karyawan!, new Date());
    await createSession(t.app.db, who.karyawan!, new Date());
    expect((await get(other.token)).statusCode).toBe(200);
  });
});

describe('the old device is told why', () => {
  const cookie = (token: string) => ({ cookie: `${SESSION_COOKIE}=${token}` });
  const call = (headers: Record<string, string>) => app.inject({ method: 'GET', url: '/v1/me', headers, remoteAddress: `10.31.0.${++ip}` });

  it('answers 401 sesi_diganti once for a session replaced by a newer sign-in', async () => {
    const first = await createSession(t.app.db, who.karyawan!, new Date());
    await createSession(t.app.db, who.karyawan!, new Date());
    const res = await call(cookie(first.token));
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('sesi_diganti');
    expect(res.json().error.message).toBe('Akun Anda masuk di perangkat lain. Silakan masuk lagi.');
    expect(String(res.headers['set-cookie'])).toMatch(new RegExp(`${SESSION_COOKIE}=;.*Max-Age=0`));
  });

  it('stops saying sesi_diganti a day after the replacement: an old token only gets perlu_masuk', async () => {
    const first = await createSession(t.app.db, who.admin!, new Date());
    await createSession(t.app.db, who.admin!, new Date());
    await t.owner.db.update(s.sessions).set({ revokedAt: new Date(Date.now() - 25 * 3600_000) }).where(eq(s.sessions.tokenHash, hashSessionToken(first.token)));
    const res = await call(cookie(first.token));
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('perlu_masuk');
  });

  it('keeps perlu_masuk for signing out, an expired session, an idle one, an ended device and an unknown token', async () => {
    const out = await createSession(t.app.db, who.pemilik!, new Date());
    await t.owner.db.update(s.sessions).set({ revokedAt: new Date(), revokedReason: 'keluar' }).where(eq(s.sessions.tokenHash, hashSessionToken(out.token)));
    const lapsed = await createSession(t.app.db, who.pemilik!, new Date());
    await t.owner.db.update(s.sessions).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(s.sessions.tokenHash, hashSessionToken(lapsed.token)));
    const idle = await createSession(t.app.db, who.pemilik!, new Date());
    await t.owner.db.update(s.sessions).set({ lastActiveAt: new Date(Date.now() - 31 * 60_000) }).where(eq(s.sessions.tokenHash, hashSessionToken(idle.token)));
    const byUser = await createSession(t.app.db, who.pemilik!, new Date());
    await t.owner.db.update(s.sessions).set({ revokedAt: new Date(), revokedReason: 'diakhiri_pengguna' }).where(eq(s.sessions.tokenHash, hashSessionToken(byUser.token)));
    for (const headers of [cookie(out.token), cookie(lapsed.token), cookie(idle.token), cookie(byUser.token), cookie('token-yang-tidak-pernah-ada'), {}]) {
      const res = await call(headers);
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('perlu_masuk');
    }
  });
});

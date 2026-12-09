/** W-17b-2: the session policy per role: maximum age, idle limit, and the cookie that says so. Time comes from a fake clock. */
import { SESSION_RULES, type SessionPolicy } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService, type OtpDelivery } from '../src/otp';
import { createSession, findSession, hashSessionToken } from '../src/session';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const T0 = new Date('2026-12-09T05:00:00Z');
const at = (minutes: number, seconds = 0) => new Date(T0.getTime() + minutes * 60_000 + seconds * 1000);
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const clock = { now: T0 };
const outbox: OtpDelivery[] = [];
const who: Record<string, string> = {};
let marketId: string;
let ip = 0;

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async (m) => { outbox.push(m); },
  });
  app = await buildApp({ services: { db: t.app.db, otp, now: () => clock.now }, allowedOrigins: [WEB] });
  await app.ready();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
  who.admin = (await createUser(t.owner.db, 'Admin', true)).id;
  who.pembeli = (await createUser(t.owner.db, 'Pembeli')).id;
  who.pemilik = (await createStoreWithData(t.owner.db, 'toko-a', marketId)).owner.id;
  who.karyawan = (await createUser(t.owner.db, 'Karyawan')).id;
  const b = await createStoreWithData(t.owner.db, 'toko-b', marketId);
  await t.owner.db.insert(s.memberships).values({ userId: who.karyawan, storeId: b.storeId, role: 'karyawan' });
  // Owner of one store and an employee of another: the strictest of the two applies.
  who.both = b.owner.id;
  const a2 = await createStoreWithData(t.owner.db, 'toko-c', marketId);
  await t.owner.db.insert(s.memberships).values({ userId: who.both, storeId: a2.storeId, role: 'karyawan' });
  // An admin who also owns a store.
  who.adminOwner = (await createUser(t.owner.db, 'Admin Pemilik', true)).id;
  const d = await createStoreWithData(t.owner.db, 'toko-d', marketId);
  await t.owner.db.insert(s.memberships).values({ userId: who.adminOwner, storeId: d.storeId, role: 'pemilik' });
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

const row = async (token: string) =>
  (await t.owner.db.select().from(s.sessions).where(eq(s.sessions.tokenHash, hashSessionToken(token))))[0]!;
const me = (token: string) => app.inject({ method: 'GET', url: '/v1/me', headers: { cookie: `__Host-bk_session=${token}` }, remoteAddress: `10.5.0.${(++ip % 200) + 1}` });

describe('the policy a session gets', () => {
  it.each<[string, SessionPolicy]>([
    ['admin', 'admin'], ['pemilik', 'pemilik'], ['karyawan', 'karyawan'], ['pembeli', 'pembeli'],
    ['both', 'karyawan'],        // owner of one store and employee of another: the stricter one
    ['adminOwner', 'admin'],     // an admin who owns a store: the strictest of all
  ])('%s gets %s, a maximum age to match, and the clock of the request', async (name, policy) => {
    const made = await createSession(t.app.db, who[name]!, at(0));
    expect(made.policy).toBe(policy);
    const saved = await row(made.token);
    expect(saved.policy).toBe(policy);
    expect(saved.expiresAt.getTime() - at(0).getTime()).toBe(SESSION_RULES[policy].maxHours * 3_600_000);
    expect(saved.lastActiveAt.getTime()).toBe(at(0).getTime());
    expect(made.maxAgeSeconds).toBe(SESSION_RULES[policy].maxHours * 3600);
  });
});

describe('idle limit', () => {
  it.each<[string, number]>([['admin', 15], ['karyawan', 15], ['pemilik', 30]])('%s: ends after %i minutes without a request, not before', async (name, idle) => {
    const { token } = await createSession(t.app.db, who[name]!, at(0));
    expect(await findSession(t.app.db, token, at(idle - 1, 59))).not.toBeNull();
    const { token: exact } = await createSession(t.app.db, who[name]!, at(0));
    expect(await findSession(t.app.db, exact, at(idle))).toBeNull(); // the limit itself already ends it, like every other limit
    const { token: second } = await createSession(t.app.db, who[name]!, at(0));
    expect(await findSession(t.app.db, second, at(idle, 1))).toBeNull();
  });

  it('a buyer has no idle limit: ten days later the session still works', async () => {
    const { token } = await createSession(t.app.db, who.pembeli!, at(0));
    expect(await findSession(t.app.db, token, at(10 * 24 * 60))).not.toBeNull();
  });

  it('activity keeps a session alive: a request every ten minutes outlasts the idle limit', async () => {
    const { token } = await createSession(t.app.db, who.karyawan!, at(0));
    for (let m = 10; m <= 60; m += 10) expect(await findSession(t.app.db, token, at(m))).not.toBeNull();
  });

  it('writes the activity time at most once a minute', async () => {
    const { token } = await createSession(t.app.db, who.pemilik!, at(0));
    await findSession(t.app.db, token, at(0, 30));
    expect((await row(token)).lastActiveAt.getTime()).toBe(at(0).getTime());
    await findSession(t.app.db, token, at(1, 1));
    expect((await row(token)).lastActiveAt.getTime()).toBe(at(1, 1).getTime());
  });

  it('does not believe an activity time far in the future: it cannot stretch the idle limit', async () => {
    const { token } = await createSession(t.app.db, who.admin!, at(0));
    await t.owner.db.update(s.sessions).set({ lastActiveAt: at(24 * 60) }).where(eq(s.sessions.tokenHash, hashSessionToken(token)));
    expect(await findSession(t.app.db, token, at(20))).toBeNull();
  });

  it('accepts a little clock skew: an activity time a few seconds ahead is fine', async () => {
    const { token } = await createSession(t.app.db, who.admin!, at(0, 30));
    expect(await findSession(t.app.db, token, at(0))).not.toBeNull();
  });
});

describe('maximum age', () => {
  it.each<[string, number]>([['admin', 8 * 60], ['karyawan', 12 * 60]])('%s: ends at the maximum age even when the session is used all the time', async (name, max) => {
    const { token } = await createSession(t.app.db, who[name]!, at(0));
    for (let m = 10; m < max; m += 10) expect(await findSession(t.app.db, token, at(m))).not.toBeNull();
    expect(await findSession(t.app.db, token, at(max, 1))).toBeNull();
  });
});

describe('maximum age of the longer policies', () => {
  it.each<[string, number]>([['pemilik', 7 * 24 * 60], ['pembeli', 30 * 24 * 60]])('%s: ends at the maximum age', async (name, max) => {
    const { token } = await createSession(t.app.db, who[name]!, at(0));
    // Used up to a minute before the end, so only the maximum age is in question (not the idle limit).
    await t.owner.db.update(s.sessions).set({ lastActiveAt: at(max - 1) }).where(eq(s.sessions.tokenHash, hashSessionToken(token)));
    expect(await findSession(t.app.db, token, at(max - 1))).not.toBeNull();
    expect(await findSession(t.app.db, token, at(max, 1))).toBeNull();
  });
});

describe('a session made before the policy existed (no policy)', () => {
  const legacy = async (userId: string) => {
    const token = `legacy-${userId}`;
    await t.owner.db.insert(s.sessions).values({ userId, tokenHash: hashSessionToken(token), expiresAt: at(60 * 24), lastActiveAt: at(0) });
    return token;
  };
  it('keeps working for a buyer until it expires, with no idle limit', async () => {
    const token = await legacy(who.pembeli!);
    expect(await findSession(t.app.db, token, at(3 * 60))).not.toBeNull();
  });
  it.each(['admin', 'pemilik', 'karyawan'])('is refused for a %s: sign in again to get the right policy', async (name) => {
    expect(await findSession(t.app.db, await legacy(who[name]!), at(1))).toBeNull();
  });
});

describe('a role that became stricter after sign-in', () => {
  it('ends the session of a buyer who became an employee, and a new one gets the new policy', async () => {
    const user = await createUser(t.owner.db, 'Calon Karyawan');
    const { token } = await createSession(t.app.db, user.id, at(0));
    expect(await findSession(t.app.db, token, at(1))).not.toBeNull();
    const store = (await t.owner.db.select().from(s.stores).where(eq(s.stores.slug, 'toko-a')))[0]!;
    await t.owner.db.insert(s.memberships).values({ userId: user.id, storeId: store.id, role: 'karyawan' });
    expect(await findSession(t.app.db, token, at(2))).toBeNull();
    expect((await createSession(t.app.db, user.id, at(2))).policy).toBe('karyawan');
  });

  it('ends the session of anyone who became an admin', async () => {
    const user = await createUser(t.owner.db, 'Calon Admin');
    const { token } = await createSession(t.app.db, user.id, at(0));
    await t.owner.db.update(s.users).set({ isPlatformAdmin: true }).where(eq(s.users.id, user.id));
    expect(await findSession(t.app.db, token, at(1))).toBeNull();
  });

  it('keeps a stricter session when the role later becomes looser: it is never granted a looser limit', async () => {
    const user = await createUser(t.owner.db, 'Karyawan Sementara');
    const store = (await t.owner.db.select().from(s.stores).where(eq(s.stores.slug, 'toko-a')))[0]!;
    await t.owner.db.insert(s.memberships).values({ userId: user.id, storeId: store.id, role: 'karyawan' });
    const { token } = await createSession(t.app.db, user.id, at(0));
    await t.owner.db.delete(s.memberships).where(eq(s.memberships.userId, user.id));
    expect(await findSession(t.app.db, token, at(10))).not.toBeNull();
    expect(await findSession(t.app.db, token, at(26))).toBeNull(); // 15 minutes idle, the employee limit
  });
});

describe('over HTTP', () => {
  it('answers 401 with a cookie that clears itself when the session is idle, so the browser stops sending it', async () => {
    const { token } = await createSession(t.app.db, who.pemilik!, at(0));
    clock.now = at(31);
    try {
      const res = await me(token);
      expect(res.statusCode).toBe(401);
      expect(String(res.headers['set-cookie'])).toMatch(/__Host-bk_session=;.*Max-Age=0/);
    } finally { clock.now = T0; }
  });

  it('logging out an idle session still clears the cookie', async () => {
    const { token } = await createSession(t.app.db, who.pemilik!, at(0));
    clock.now = at(31);
    try {
      const res = await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: { cookie: `__Host-bk_session=${token}`, origin: WEB } });
      expect(res.statusCode).toBe(401);
      expect(String(res.headers['set-cookie'])).toMatch(/Max-Age=0/);
    } finally { clock.now = T0; }
  });

  it('a public route stays open to a browser with a dead cookie, and the cookie is cleared', async () => {
    const { token } = await createSession(t.app.db, who.pemilik!, at(0));
    clock.now = at(31);
    try {
      const res = await app.inject({ method: 'GET', url: '/v1/support-contact', headers: { cookie: `__Host-bk_session=${token}` }, remoteAddress: '10.8.0.1' });
      expect(res.statusCode).toBe(200);
      expect(String(res.headers['set-cookie'])).toMatch(/__Host-bk_session=;.*Max-Age=0/);
    } finally { clock.now = T0; }
  });

  it('signing in again with a dead cookie ends with the new cookie, not the clearing one', async () => {
    const phone = '081300000001';
    await t.owner.db.execute(await import('drizzle-orm').then(({ sql }) => sql`select auth_cari_atau_buat_pengguna(${'+6281300000001'}, 'Baru')`));
    const dead = await createSession(t.app.db, who.pemilik!, at(0));
    clock.now = at(31);
    try {
      await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { phone }, headers: { origin: WEB }, remoteAddress: '10.6.0.1' });
      const code = outbox.filter((m) => m.to === '+6281300000001').at(-1)!.text.match(/\b\d{6}\b/)![0];
      const res = await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { phone, code },
        headers: { origin: WEB, cookie: `__Host-bk_session=${dead.token}` }, remoteAddress: '10.6.0.1' });
      expect(res.statusCode).toBe(200);
      const cookies = [res.headers['set-cookie']].flat().map(String);
      expect(cookies.at(-1)).toMatch(/__Host-bk_session=[A-Za-z0-9_-]{20,};/);
      expect(cookies.at(-1)).toContain(`Max-Age=${SESSION_RULES.pembeli.maxHours * 3600}`);
    } finally { clock.now = T0; }
  });

  it('a signed-in owner sees the idle limit slide: requests keep it open', async () => {
    const { token } = await createSession(t.app.db, who.pemilik!, at(0));
    try {
      for (const m of [20, 40, 60]) { clock.now = at(m); expect((await me(token)).statusCode).toBe(200); }
    } finally { clock.now = T0; }
  });
});

describe('what the person is told when the session is gone (W-17e)', () => {
  const me = (cookie?: string) => app.inject({
    method: 'GET', url: '/v1/me', headers: cookie ? { cookie } : {}, remoteAddress: '10.9.0.1',
  });

  it('says the session ended when a cookie arrives that no longer opens one, and keeps the same code', async () => {
    const { token } = await createSession(t.app.db, who.pemilik!, T0);
    clock.now = at(31);
    try {
      const res = await me(`__Host-bk_session=${token}`);
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('perlu_masuk');
      expect(res.json().error.message).toMatch(/sesi Anda sudah berakhir/i);
    } finally { clock.now = T0; }
  });

  it('answers a made-up cookie exactly like an expired one, so it reveals nothing about which sessions exist', async () => {
    const fake = await me('__Host-bk_session=tidak-pernah-ada');
    const { token } = await createSession(t.app.db, who.pemilik!, T0);
    clock.now = at(31);
    try {
      const expired = await me(`__Host-bk_session=${token}`);
      expect(fake.statusCode).toBe(expired.statusCode);
      expect(fake.json()).toEqual(expired.json());
    } finally { clock.now = T0; }
  });

  it('keeps the plain message for a visitor who never signed in', async () => {
    const res = await me();
    expect(res.statusCode).toBe(401);
    expect(res.json().error.message).toBe('Silakan masuk dulu.');
  });
});

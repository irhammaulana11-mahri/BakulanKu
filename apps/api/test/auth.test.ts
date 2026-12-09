/** T03: login by OTP, cookie sessions, logout, /me and the cross-site check. */
import { createHash } from 'node:crypto';
import { PERMISSIONS } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService, type OtpDelivery } from '../src/otp';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
let outbox: OtpDelivery[];
let phoneSeq = 0;

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix,
    deliver: async (message) => { outbox.push(message); },
  });
  app = await buildApp({ services: { db: t.app.db, otp }, allowedOrigins: [WEB] });
  await app.ready();
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});
beforeEach(() => { outbox = []; });

const newPhone = () => `08123${String(++phoneSeq).padStart(6, '0')}`;
const e164 = (local: string) => `+62${local.slice(1)}`;
// One address per phone, as if each user had their own connection: the per-IP limit is not under test here.
const addressOf = (payload?: object) => {
  const digits = (payload as { phone?: string } | undefined)?.phone?.slice(-6) ?? '0';
  return `10.${Number(digits.slice(0, 2))}.${Number(digits.slice(2, 4))}.${Number(digits.slice(4))}`;
};
const post = (url: string, payload?: object, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload, headers: { origin: WEB, ...headers }, remoteAddress: addressOf(payload) });
const codeFor = (phone: string) => outbox.filter((m) => m.to === e164(phone)).at(-1)!.text.match(/\b\d{6}\b/)![0];
type Cookie = { name: string; value: string; maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string };
const sessionCookie = (response: { cookies: object[] }) =>
  (response.cookies as Cookie[]).find((c) => c.name === '__Host-bk_session');

async function login(phone = newPhone()) {
  await post('/v1/auth/otp/request', { phone });
  const response = await post('/v1/auth/otp/verify', { phone, code: codeFor(phone) });
  expect(response.statusCode).toBe(200);
  return { phone, response, cookie: `__Host-bk_session=${sessionCookie(response)!.value}` };
}
const me = (cookie: string) => app.inject({ method: 'GET', url: '/v1/me', headers: { cookie } });

describe('asking for a code', () => {
  it('sends it and answers the same for known and unknown numbers', async () => {
    const known = await login();
    outbox = [];
    const answers = await Promise.all([known.phone, newPhone()].map((phone) => post('/v1/auth/otp/request', { phone })));
    expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
    expect(answers[0]!.json()).toEqual(answers[1]!.json());
    expect(outbox).toHaveLength(2);
  });

  it('asks to wait when asked again too soon', async () => {
    const phone = newPhone();
    await post('/v1/auth/otp/request', { phone });
    const again = await post('/v1/auth/otp/request', { phone });
    expect(again.statusCode).toBe(429);
    expect(again.json().error).toMatchObject({ code: 'terlalu_sering' });
    expect(again.json().error.message).toMatch(/detik/);
    expect(Number(again.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('logging in', () => {
  it('creates the user once and sets a safe session cookie', async () => {
    const first = await login();
    const cookie = sessionCookie(first.response)!;
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
    expect(cookie.maxAge).toBeGreaterThan(29 * 86_400);
    expect(first.response.json().user).toMatchObject({ phone: e164(first.phone), isPlatformAdmin: false });

    const second = await login(first.phone);
    expect(second.response.json().user.id).toBe(first.response.json().user.id);
    expect(second.cookie).not.toBe(first.cookie);
  });

  it('stores only a hash of the session token', async () => {
    const { response } = await login();
    const token = sessionCookie(response)!.value;
    const rows = await t.owner.db.select().from(s.sessions).where(eq(s.sessions.userId, response.json().user.id));
    expect(rows.map((row) => row.tokenHash)).toEqual([createHash('sha256').update(token).digest('base64url')]);
    expect(token.length).toBeGreaterThanOrEqual(43);
  });

  it('refuses a wrong code and says how many tries are left', async () => {
    const phone = newPhone();
    await post('/v1/auth/otp/request', { phone });
    const code = codeFor(phone);
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    const response = await post('/v1/auth/otp/verify', { phone, code: wrong });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatchObject({ code: 'kode_salah' });
    expect(response.json().error.message).toMatch(/4 kali/);
    expect(sessionCookie(response)).toBeUndefined();
  });

  it('refuses a code that was never sent', async () => {
    const response = await post('/v1/auth/otp/verify', { phone: newPhone(), code: '123456' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('kode_tidak_berlaku');
  });
});

describe('using a session', () => {
  it('opens /me, and logging out ends it everywhere it was used', async () => {
    const { cookie } = await login();
    expect((await me(cookie)).statusCode).toBe(200);
    const out = await post('/v1/auth/logout', undefined, { cookie });
    expect(out.statusCode).toBe(204);
    expect(sessionCookie(out)).toMatchObject({ value: '', maxAge: 0 });
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it.each([
    ['no cookie', ''],
    ['a made-up token', '__Host-bk_session=bukan-token-asli'],
    ['an empty token', '__Host-bk_session='],
  ])('refuses %s', async (_label, cookie) => {
    const response = await me(cookie);
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('perlu_masuk');
  });

  it('refuses an expired or revoked session', async () => {
    const expired = await login();
    const revoked = await login();
    const userOf = (x: typeof expired) => x.response.json().user.id as string;
    await t.owner.db.update(s.sessions).set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(s.sessions.userId, userOf(expired)));
    await t.owner.db.update(s.sessions).set({ revokedAt: new Date() }).where(eq(s.sessions.userId, userOf(revoked)));
    expect((await me(expired.cookie)).statusCode).toBe(401);
    expect((await me(revoked.cookie)).statusCode).toBe(401);
  });

  it('logging out without a session is harmless', async () => {
    expect((await post('/v1/auth/logout')).statusCode).toBe(401);
  });
});

describe('signing out everywhere', () => {
  it('ends every session of that person and nobody else', async () => {
    const phone = newPhone();
    const first = await login(phone);
    const second = await login(phone);
    const other = await login();
    const response = await post('/v1/auth/logout-all', undefined, { cookie: second.cookie });
    expect(response.statusCode).toBe(204);
    expect(sessionCookie(response)).toMatchObject({ value: '', maxAge: 0 });
    for (const cookie of [first.cookie, second.cookie]) expect((await me(cookie)).statusCode).toBe(401);
    expect((await me(other.cookie)).statusCode).toBe(200);
  });

  it('needs a session', async () => {
    expect((await post('/v1/auth/logout-all')).statusCode).toBe(401);
  });
});

describe('the session cookie', () => {
  it('is bound to this host, so another application on the same domain cannot plant one', async () => {
    const { response } = await login();
    expect(sessionCookie(response)).toMatchObject({ name: '__Host-bk_session', secure: true, httpOnly: true, path: '/' });
    expect(sessionCookie(response)).not.toHaveProperty('domain');
  });
});

describe('/me', () => {
  it('lists the stores with the permissions of each role and the plan', async () => {
    const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
    const store = await createStoreWithData(t.owner.db, 'toko-me', market!.id);
    const staff = await login();
    const staffId = staff.response.json().user.id as string;
    await t.owner.db.insert(s.memberships).values({
      userId: staffId, storeId: store.storeId, role: 'karyawan', grants: { 'produk.ubah': true, 'kas.koreksi': true },
    });

    // The role came after sign-in, so the old session is no longer enough (W-17b-2): sign in again.
    expect((await me(staff.cookie)).statusCode).toBe(401);
    const again = await login(staff.phone);
    const [entry] = (await me(again.cookie)).json().stores;
    expect(entry).toMatchObject({ storeId: store.storeId, slug: 'toko-me', role: 'karyawan', plan: 'pemula', trialEndsAt: null });
    expect(entry.permissions).toContain('produk.ubah');
    expect(entry.permissions).not.toContain('kas.koreksi');
    expect(entry.permissions).not.toContain('kas.lihat_laporan');

    const ownerPhone = '0' + store.owner.phone.slice(3);
    const owner = await login(ownerPhone);
    expect((await me(owner.cookie)).json().stores[0].permissions).toEqual([...PERMISSIONS]);
  });

  it('shows nothing of other users', async () => {
    const other = await createUser(t.owner.db, 'Orang lain');
    const { cookie } = await login();
    const body = (await me(cookie)).json();
    expect(JSON.stringify(body)).not.toContain(other.id);
    expect(body.stores).toEqual([]);
  });
});

describe('requests from other sites', () => {
  it.each([
    ['another origin', { origin: 'https://jahat.example' }],
    ['a cross-site fetch without origin', { origin: '', 'sec-fetch-site': 'cross-site' }],
    ['the literal null origin', { origin: 'null' }],
  ])('refuses a change from %s', async (_label, headers) => {
    const { cookie } = await login();
    const response = await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: { cookie, ...headers } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('asal_tidak_diizinkan');
    expect((await me(cookie)).statusCode).toBe(200);
  });

  it('allows reading from anywhere and changes from tools without a browser', async () => {
    const { cookie } = await login();
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: { cookie, origin: 'https://jahat.example' } })).statusCode)
      .toBe(200);
    expect((await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: { cookie } })).statusCode).toBe(204);
  });
});

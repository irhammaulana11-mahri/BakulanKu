/** T28: platform admins prove a second factor (TOTP) before any admin route answers. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createSession, hashSessionToken } from '../src/session';
import { base32, createTotpGate, matchingStep, openKey, sealKey, setTotpKey, totpCode, totpIsFresh } from '../src/totp';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const SECRET = 'test-totp-encryption-key-long-enough-123';
const STATE = '/v1/admin/totp';
const VERIFY = '/v1/admin/totp/verify';
const SETTINGS = '/v1/admin/settings';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const clock = { now: new Date('2026-12-08T03:00:00Z') };

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {},
  });
  const totp = createTotpGate({ redis: r.redis, secret: SECRET, keyPrefix: `${r.prefix}totp:` });
  app = await buildApp({ services: { db: t.app.db, otp, totp, now: () => clock.now }, allowedOrigins: [WEB] });
  await app.ready();
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});
beforeEach(() => { clock.now = new Date('2026-12-08T03:00:00Z'); });

async function signedIn(options: { admin?: boolean; withKey?: boolean } = {}) {
  const { admin = true, withKey = true } = options;
  const user = await createUser(t.owner.db, 'Orang', admin);
  const key = withKey ? await setTotpKey(t.owner.db, SECRET, user.id) : undefined;
  const { token } = await createSession(t.app.db, user.id, clock.now);
  return { id: user.id, key: key!, cookie: `__Host-bk_session=${token}`, tokenHash: hashSessionToken(token) };
}
const get = (url: string, cookie: string) => app.inject({ url, headers: { cookie } });
// A new address each time: the per-address limit is another test's business, this file is about the per-admin one.
let ipSeq = 0;
const verify = (cookie: string, code: unknown) => app.inject({
  method: 'POST', url: VERIFY, headers: { origin: WEB, cookie }, payload: { code }, remoteAddress: `10.9.0.${++ipSeq}`,
});
const codeNow = (key: Buffer, offsetSteps = 0) => totpCode(key, Math.floor(clock.now.getTime() / 30_000) + offsetSteps);
const wrong = (key: Buffer) => {
  const valid = [-1, 0, 1].map((o) => codeNow(key, o));
  return ['000000', '111111', '222222', '333333'].find((c) => !valid.includes(c))!;
};
const auditOf = (userId: string) => t.owner.db.select({ action: s.auditLogs.action, result: s.auditLogs.result })
  .from(s.auditLogs).where(eq(s.auditLogs.actorUserId, userId));

describe('the code itself', () => {
  const rfcKey = Buffer.from('12345678901234567890');

  it.each([[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']])(
    'matches RFC 6238 at second %i', (second, code) => {
      expect(totpCode(rfcKey, Math.floor(second / 30))).toBe(code);
    });

  it('accepts one step of clock drift either way and no more', () => {
    const at = new Date(1111111109_000);
    const step = Math.floor(1111111109 / 30);
    expect(matchingStep(rfcKey, totpCode(rfcKey, step - 1), at)).toBe(step - 1);
    expect(matchingStep(rfcKey, totpCode(rfcKey, step + 1), at)).toBe(step + 1);
    expect(matchingStep(rfcKey, totpCode(rfcKey, step - 2), at)).toBeNull();
    expect(matchingStep(rfcKey, totpCode(rfcKey, step + 2), at)).toBeNull();
  });

  it('writes keys the way authenticator apps read them', () => {
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });

  it('stores keys encrypted, and refuses a changed or foreign one', () => {
    const sealed = sealKey(SECRET, rfcKey);
    expect(sealed).not.toContain(base32(rfcKey));
    expect(sealed).not.toContain(rfcKey.toString('base64'));
    expect(openKey(SECRET, sealed).equals(rfcKey)).toBe(true);
    expect(() => openKey('another-secret-that-is-long-enough-12345', sealed)).toThrow();
    const bytes = Buffer.from(sealed, 'base64');
    bytes[bytes.length - 1]! ^= 1;
    expect(() => openKey(SECRET, bytes.toString('base64'))).toThrow();
  });
});

describe('admin routes', () => {
  it('stay closed to an admin who only passed the WhatsApp code', async () => {
    const admin = await signedIn();
    const response = await get(SETTINGS, admin.cookie);
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('perlu_totp');
    expect((await get(STATE, admin.cookie)).json()).toEqual({ verified: false });
  });

  it('open after the authenticator code, and the success is recorded', async () => {
    const admin = await signedIn();
    expect((await verify(admin.cookie, codeNow(admin.key))).statusCode).toBe(204);
    expect((await get(SETTINGS, admin.cookie)).statusCode).toBe(200);
    expect((await get(STATE, admin.cookie)).json()).toEqual({ verified: true });
    expect(await auditOf(admin.id)).toContainEqual({ action: 'admin.totp', result: 'berhasil' });
  });

  it('a proven code lasts as long as the admin session and no longer: the session ends at eight hours', async () => {
    const admin = await signedIn();
    await verify(admin.cookie, codeNow(admin.key));
    const start = clock.now;
    // Used every ten minutes the session stays open, so only the maximum age ends it.
    for (let minutes = 10; minutes < 8 * 60; minutes += 10) {
      clock.now = new Date(start.getTime() + minutes * 60_000);
      expect((await get(SETTINGS, admin.cookie)).statusCode).toBe(200);
    }
    clock.now = new Date(start.getTime() + 8 * 3600_000 + 1000);
    expect((await get(SETTINGS, admin.cookie)).statusCode).toBe(401);
  });

  it('knows a proof is stale after the admin policy age, whatever the session says', () => {
    const proven = new Date('2026-12-08T03:00:00Z');
    expect(totpIsFresh(proven, new Date(proven.getTime() + 8 * 3600_000 - 1000))).toBe(true);
    expect(totpIsFresh(proven, new Date(proven.getTime() + 8 * 3600_000))).toBe(false);
    expect(totpIsFresh(null, proven)).toBe(false);
  });

  it('are opened only for the session that proved it', async () => {
    const admin = await signedIn();
    await verify(admin.cookie, codeNow(admin.key));
    const other = `__Host-bk_session=${(await createSession(t.app.db, admin.id, clock.now)).token}`;
    expect((await get(SETTINGS, other)).json().error.code).toBe('perlu_totp');
  });
});

describe('entering the code', () => {
  it('refuses a wrong code and records the attempt', async () => {
    const admin = await signedIn();
    const response = await verify(admin.cookie, wrong(admin.key));
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('kode_salah');
    expect(await auditOf(admin.id)).toContainEqual({ action: 'admin.totp', result: 'ditolak' });
    expect((await get(SETTINGS, admin.cookie)).statusCode).toBe(403);
  });

  it('takes each code once, also from another session', async () => {
    const admin = await signedIn();
    const code = codeNow(admin.key);
    await verify(admin.cookie, code);
    const other = `__Host-bk_session=${(await createSession(t.app.db, admin.id, clock.now)).token}`;
    expect((await verify(other, code)).statusCode).toBe(400);
    expect((await get(SETTINGS, other)).statusCode).toBe(403);
  });

  it('locks after five wrong codes, even for the right one', async () => {
    const admin = await signedIn();
    for (let i = 0; i < 5; i++) expect((await verify(admin.cookie, wrong(admin.key))).statusCode).toBe(400);
    const response = await verify(admin.cookie, codeNow(admin.key));
    expect(response.statusCode).toBe(429);
    expect((await get(SETTINGS, admin.cookie)).statusCode).toBe(403);
  });

  it('tells an admin without a key to set one up on the server', async () => {
    const admin = await signedIn({ withKey: false });
    const response = await verify(admin.cookie, '123456');
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('totp_belum_diatur');
  });

  it('is for admins only', async () => {
    const person = await signedIn({ admin: false, withKey: false });
    expect((await verify(person.cookie, '123456')).statusCode).toBe(403);
    expect((await get(STATE, person.cookie)).statusCode).toBe(403);
    expect((await verify('', '123456')).statusCode).toBe(401);
  });

  it('validates the shape of the code', async () => {
    const admin = await signedIn();
    for (const code of ['12345', '1234567', 'abcdef', 123456]) expect((await verify(admin.cookie, code)).statusCode).toBe(400);
  });
});

describe('a new key', () => {
  it('ends the access that the old key had opened', async () => {
    const admin = await signedIn();
    await verify(admin.cookie, codeNow(admin.key));
    const next = await setTotpKey(t.owner.db, SECRET, admin.id);
    expect((await get(SETTINGS, admin.cookie)).json().error.code).toBe('perlu_totp');
    expect((await verify(admin.cookie, codeNow(admin.key, 1))).statusCode).toBe(400);
    expect((await verify(admin.cookie, codeNow(next, 1))).statusCode).toBe(204);
  });
});

describe('the database', () => {
  const asUser = (userId: string, query: ReturnType<typeof sql>) => t.app.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return (await tx.execute(query)).rows;
  });

  it('shows a key only to its own admin and never lets the application add or remove one', async () => {
    const mine = await signedIn();
    const theirs = await signedIn();
    expect(await asUser(mine.id, sql`select user_id from admin_totp`)).toEqual([{ user_id: mine.id }]);
    await expect(asUser(mine.id, sql`delete from admin_totp`)).rejects.toThrow();
    await expect(asUser(mine.id, sql`update admin_totp set kunci_terenkripsi = 'x'`)).rejects.toThrow();
    const intruder = await createUser(t.owner.db, 'Baru', true);
    await expect(asUser(intruder.id, sql`insert into admin_totp (user_id, kunci_terenkripsi) values (${intruder.id}, 'x')`))
      .rejects.toThrow();
    expect(await asUser(mine.id, sql`update admin_totp set langkah_terakhir = 1 where user_id = ${theirs.id} returning user_id`))
      .toEqual([]);
  });
});

/** Admin sign-in with e-mail, password and authenticator code; the WhatsApp code no longer opens an admin account. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { setAdminCredentials } from '../src/admin-cli';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createTotpGate, setTotpKey, totpCode } from '../src/totp';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const SECRET = 'test-totp-encryption-key-long-enough-123';
const PASSWORD = 'kuda-hijau-menyeberang-jalan';
const LOGIN = '/v1/admin/auth/login';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const clock = { now: new Date('2026-12-08T03:00:00Z') };
const sent: string[] = [];
const texts: string[] = [];
let otp: ReturnType<typeof createOtpService>;
let ip = 0;

beforeAll(async () => {
  t = await createTestDatabase();
  otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async (m) => { sent.push(m.to); texts.push(m.text); } });
  const totp = createTotpGate({ redis: r.redis, secret: SECRET, keyPrefix: `${r.prefix}totp:` });
  app = await buildApp({ services: { db: t.app.db, otp, totp, now: () => clock.now }, allowedOrigins: [WEB] });
  await app.ready();
}, 60_000);
afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });

let n = 0;
async function adminAccount() {
  const user = await createUser(t.owner.db, `Admin ${++n}`, true);
  const email = `admin${n}@contoh.id`;
  await setAdminCredentials(t.owner.db, user.id, email, PASSWORD);
  const key = await setTotpKey(t.owner.db, SECRET, user.id);
  return { user, email, key };
}
const codeAt = (key: Buffer, offset = 0) => totpCode(key, Math.floor(clock.now.getTime() / 30_000) + offset);
const login = (payload: object) => app.inject({ method: 'POST', url: LOGIN, headers: { origin: WEB }, payload, remoteAddress: `10.7.0.${++ip}` });
const rowOf = async (id: string) => (await t.owner.db.select().from(s.adminCredentials).where(eq(s.adminCredentials.userId, id)))[0]!;

describe('signing in', () => {
  it('opens a session that already has the second factor, and the admin routes answer', async () => {
    const a = await adminAccount();
    const res = await login({ email: a.email.toUpperCase(), password: PASSWORD, code: codeAt(a.key) });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().user).toMatchObject({ id: a.user.id, isPlatformAdmin: true });
    const cookie = String(res.headers['set-cookie']).split(';')[0]!;
    const state = await app.inject({ url: '/v1/admin/totp', headers: { cookie } });
    expect(state.json()).toEqual({ verified: true });
    const audit = await t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.actorUserId, a.user.id));
    expect(audit.find((x) => x.action === 'admin.login')).toMatchObject({ result: 'berhasil' });
    expect(JSON.stringify(audit)).not.toContain(PASSWORD);
  });

  it('notes the device the session was made on, and gives the browser a device cookie', async () => {
    const a = await adminAccount();
    const res = await app.inject({ method: 'POST', url: LOGIN, remoteAddress: `10.7.0.${++ip}`,
      headers: { origin: WEB, 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0' },
      payload: { email: a.email, password: PASSWORD, code: codeAt(a.key) } });
    expect(res.statusCode, res.body).toBe(200);
    const names = (res.cookies as { name: string }[]).map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(['__Host-bk_session', '__Host-bk_device']));
    const [session] = await t.owner.db.select().from(s.sessions).where(eq(s.sessions.userId, a.user.id));
    expect(session).toMatchObject({ deviceLabel: 'Firefox di Windows' });
    expect(session!.deviceHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('answers the same for a wrong password, a wrong code and an unknown e-mail', async () => {
    const a = await adminAccount();
    const answers = await Promise.all([
      login({ email: a.email, password: 'salah-salah-salah-salah', code: codeAt(a.key) }),
      login({ email: a.email, password: PASSWORD, code: '000000' }),
      login({ email: 'tidak-ada@contoh.id', password: PASSWORD, code: codeAt(a.key) }),
    ]);
    for (const res of answers) expect(res.statusCode).toBe(401);
    expect(new Set(answers.map((res) => res.body)).size).toBe(1);
    expect(answers[0]!.json().error.code).toBe('login_gagal');
    expect(answers[0]!.headers['set-cookie']).toBeUndefined();
  });

  it('a code works once: the same code a second time is refused', async () => {
    const a = await adminAccount();
    const code = codeAt(a.key);
    expect((await login({ email: a.email, password: PASSWORD, code })).statusCode).toBe(200);
    expect((await login({ email: a.email, password: PASSWORD, code })).statusCode).toBe(401);
  });

  it('does not spend the code, nor count against the code limit, when the password is wrong', async () => {
    const a = await adminAccount();
    await login({ email: a.email, password: 'salah-salah-salah-salah', code: codeAt(a.key) });
    expect((await rowOf(a.user.id)).failedStreak).toBe(1);
    expect((await login({ email: a.email, password: PASSWORD, code: codeAt(a.key) })).statusCode).toBe(200);
    expect((await rowOf(a.user.id)).failedStreak).toBe(0);
  });

  it('locks after five failures in a row: even the right password and code are refused until the lock has passed', async () => {
    const a = await adminAccount();
    for (let i = 0; i < 5; i += 1) await login({ email: a.email, password: 'salah-salah-salah-salah', code: '000000' });
    expect((await rowOf(a.user.id)).lockedUntil).not.toBeNull();
    const locked = await login({ email: a.email, password: PASSWORD, code: codeAt(a.key) });
    expect(locked.statusCode).toBe(401);
    expect(locked.json().error.code).toBe('login_gagal');
    clock.now = new Date(clock.now.getTime() + 16 * 60_000);
    expect((await login({ email: a.email, password: PASSWORD, code: codeAt(a.key) })).statusCode).toBe(200);
    clock.now = new Date('2026-12-08T03:00:00Z');
  });

  it('refuses a user who is not an admin even if a credentials row exists for them', async () => {
    const plain = await createUser(t.owner.db, 'Biasa');
    await t.owner.db.insert(s.adminCredentials).values({ userId: plain.id, email: 'biasa@contoh.id', passwordHash: 'x' });
    const key = await setTotpKey(t.owner.db, SECRET, plain.id);
    expect((await login({ email: 'biasa@contoh.id', password: PASSWORD, code: codeAt(key) })).statusCode).toBe(401);
  });

  it('rejects a malformed body without touching the password', async () => {
    expect((await login({ email: 'bukan-surel', password: PASSWORD, code: '123456' })).statusCode).toBe(400);
    expect((await login({ email: 'a@b.id', password: 'x'.repeat(201), code: '123456' })).statusCode).toBe(400);
    expect((await login({ email: 'a@b.id', password: PASSWORD, code: '12' })).statusCode).toBe(400);
  });

  it('the old way is closed: a WhatsApp code opens no admin account and none is sent to an admin number', async () => {
    const a = await adminAccount();
    sent.length = 0;
    const request = await app.inject({ method: 'POST', url: '/v1/auth/otp/request', headers: { origin: WEB }, payload: { phone: a.user.phone }, remoteAddress: `10.8.0.${++ip}` });
    expect(request.statusCode).toBe(200);
    expect(request.json()).toEqual(otp.answerShape());
    expect(sent).toEqual([]);
    // The wait between requests is the same as for any other number, so the answer does not tell who is an admin.
    const again = await app.inject({ method: 'POST', url: '/v1/auth/otp/request', headers: { origin: WEB }, payload: { phone: a.user.phone }, remoteAddress: `10.8.0.${++ip}` });
    expect(again.statusCode).toBe(429);
    expect(sent).toEqual([]);
    // A code that was sent before the rule: still no session.
    const b = await adminAccount();
    await otp.request('login', b.user.phone);
    const code = /\b(\d{6})\b/.exec(texts.at(-1)!)![1]!;
    const verify = await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', headers: { origin: WEB }, payload: { phone: b.user.phone, code }, remoteAddress: `10.8.0.${++ip}` });
    expect(verify.statusCode).toBe(400);
    expect(verify.json().error.code).toBe('kode_tidak_berlaku');
    expect(verify.headers['set-cookie']).toBeUndefined();
    // A phone number that is not an admin's still signs in this way.
    const plain = await createUser(t.owner.db, 'Pembeli');
    await otp.request('login', plain.phone);
    const ok = await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', headers: { origin: WEB }, payload: { phone: plain.phone, code: /\b(\d{6})\b/.exec(texts.at(-1)!)![1]! }, remoteAddress: `10.8.0.${++ip}` });
    expect(ok.statusCode).toBe(200);
  });
});

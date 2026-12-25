/** The owner is told on WhatsApp when the account is opened on a device not seen before. Nobody else, and never a first sign-in. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { DEVICE_COOKIE } from '../src/device';
import { createOtpService, type OtpDelivery } from '../src/otp';
import { createSession } from '../src/session';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const FIREFOX_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
let codes: OtpDelivery[];
let notices: OtpDelivery[];
let failNotify = false;
let ip = 0;
let marketId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix,
    deliver: async (message) => { codes.push(message); },
  });
  app = await buildApp({
    services: {
      db: t.app.db, otp, deviceSecret: 'test-device-secret-long-enough-123456', webUrl: 'https://bakulanku.id',
      notify: async (message) => { if (failNotify) throw new Error('antrean mati'); notices.push(message); },
    },
    allowedOrigins: [WEB],
  });
  await app.ready();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
});
afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });
beforeEach(() => { codes = []; notices = []; failNotify = false; });

const local = (phone: string) => `0${phone.slice(3)}`;
async function signIn(phone: string, headers: Record<string, string> = {}) {
  const remoteAddress = `10.40.${++ip % 250}.1`;
  await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { phone: local(phone) }, headers: { origin: WEB }, remoteAddress });
  const code = codes.filter((m) => m.to === phone).at(-1)!.text.match(/\b\d{6}\b/)![0];
  return app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { phone: local(phone), code }, headers: { origin: WEB, ...headers }, remoteAddress });
}
const deviceCookieOf = (res: { cookies: { name: string; value: string }[] }) => res.cookies.find((c) => c.name === DEVICE_COOKIE)!.value;
const withDevice = (value: string, userAgent = CHROME_ANDROID) => ({ cookie: `${DEVICE_COOKIE}=${value}`, 'user-agent': userAgent });
let n = 0;
const newOwner = async () => (await createStoreWithData(t.owner.db, `notice-${++n}`, marketId)).owner;

describe('an owner signing in', () => {
  it('is told once about a device not seen before, with the device named, and not about the first sign-in or the same device', async () => {
    const owner = await newOwner();
    const first = await signIn(owner.phone, { 'user-agent': CHROME_ANDROID });
    expect(first.statusCode, first.body).toBe(200);
    expect(notices).toEqual([]);

    const same = await signIn(owner.phone, withDevice(deviceCookieOf(first)));
    expect(same.statusCode).toBe(200);
    expect(notices).toEqual([]);

    const other = await signIn(owner.phone, { 'user-agent': FIREFOX_WINDOWS });
    expect(other.statusCode).toBe(200);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ to: owner.phone, kind: 'keamanan' });
    expect(notices[0]!.storeId).toBeUndefined();
    expect(notices[0]!.text).toContain('Firefox di Windows');
    expect(notices[0]!.text).toContain('https://bakulanku.id/pedagang/profil');
    expect(notices[0]!.text).toMatch(/WIB/);

    // The device that was new is known from now on.
    await signIn(owner.phone, withDevice(deviceCookieOf(other), FIREFOX_WINDOWS));
    expect(notices).toHaveLength(1);
  });

  it('says nothing that could be used against the owner: no phone number, no code, no address', async () => {
    const owner = await newOwner();
    await signIn(owner.phone, { 'user-agent': CHROME_ANDROID });
    await signIn(owner.phone, { 'user-agent': FIREFOX_WINDOWS });
    const text = notices[0]!.text;
    expect(text).not.toContain(owner.phone);
    expect(text).not.toContain(local(owner.phone));
    expect(text).not.toMatch(/\b\d{6}\b/);
    expect(text).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  });

  it('is not told when the earlier sessions have no device record (made before devices were noted)', async () => {
    const owner = await newOwner();
    await createSession(t.app.db, owner.id, new Date());
    const res = await signIn(owner.phone, { 'user-agent': FIREFOX_WINDOWS });
    expect(res.statusCode).toBe(200);
    expect(notices).toEqual([]);
    const next = await signIn(owner.phone, { 'user-agent': CHROME_ANDROID });
    expect(next.statusCode).toBe(200);
    expect(notices).toHaveLength(1);
  });

  it('still signs in, with a session, when the notice cannot be queued', async () => {
    const owner = await newOwner();
    await signIn(owner.phone, { 'user-agent': CHROME_ANDROID });
    failNotify = true;
    const res = await signIn(owner.phone, { 'user-agent': FIREFOX_WINDOWS });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().user.id).toBe(owner.id);
    expect(res.cookies.some((c) => c.name === '__Host-bk_session')).toBe(true);
    expect(notices).toEqual([]);
    const live = await t.owner.db.select().from(s.sessions).where(eq(s.sessions.userId, owner.id));
    expect(live.length).toBe(2);
  });
});

describe('nobody else is told', () => {
  it('an employee, who has one session at a time, gets no notice on a new device', async () => {
    const owner = await newOwner();
    const worker = await createUser(t.owner.db, 'Karyawan');
    const [membership] = await t.owner.db.select().from(s.memberships).where(eq(s.memberships.userId, owner.id));
    await t.owner.db.insert(s.memberships).values({ userId: worker.id, storeId: membership!.storeId, role: 'karyawan' });
    await signIn(worker.phone, { 'user-agent': CHROME_ANDROID });
    const res = await signIn(worker.phone, { 'user-agent': FIREFOX_WINDOWS });
    expect(res.statusCode).toBe(200);
    expect(notices).toEqual([]);
  });

  it('a buyer gets no notice on a new device', async () => {
    const buyer = await createUser(t.owner.db, 'Pembeli');
    await signIn(buyer.phone, { 'user-agent': CHROME_ANDROID });
    const res = await signIn(buyer.phone, { 'user-agent': FIREFOX_WINDOWS });
    expect(res.statusCode).toBe(200);
    expect(notices).toEqual([]);
  });
});

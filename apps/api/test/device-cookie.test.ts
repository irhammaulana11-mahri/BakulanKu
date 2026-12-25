/** Sesi per perangkat, tahap 1: the device cookie, the short label, and what is kept about the device. Nothing else changes. */
import { createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import type { FastifyRequest } from 'fastify';
import { DEVICE_COOKIE, deviceHash, deviceLabel, deviceOfRequest, newDeviceId } from '../src/device';
import { createOtpService, type OtpDelivery } from '../src/otp';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const SECRET = 'perangkat-rahasia-yang-cukup-panjang-123456';
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

describe('deviceLabel', () => {
  it.each([
    [CHROME_ANDROID, 'Chrome di Android'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'Safari di iPhone'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0', 'Firefox di Windows'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0', 'Edge di Windows'],
    ['Mozilla/5.0 (Linux; Android 12; SAMSUNG SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36', 'Samsung Internet di Android'],
    [undefined, 'Peramban tidak dikenal'],
    ['', 'Peramban tidak dikenal'],
  ])('names %j as %s', (userAgent, label) => {
    expect(deviceLabel(userAgent)).toBe(label);
  });

  it('never repeats what the client sent, whatever it sent', () => {
    for (const agent of ['x'.repeat(5000), '<script>alert(1)</script>', "'; drop table sesi; --", 'Mozilla/5.0 (Linux; Android 13; +6281234567890) Chrome/126.0']) {
      const label = deviceLabel(agent);
      expect(label.length).toBeLessThanOrEqual(60);
      expect(label).toMatch(/^[A-Za-z ]+$/);
      expect(label).not.toContain('6281234567890');
    }
  });
});

describe('deviceHash', () => {
  it('is a keyed hash of the id: not the id, the same for the same id, different with another secret', () => {
    const id = newDeviceId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const hash = deviceHash(SECRET, id);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(id);
    expect(deviceHash(SECRET, id)).toBe(hash);
    expect(deviceHash('rahasia-lain-yang-juga-panjang-1234567', id)).not.toBe(hash);
    expect(hash).toBe(createHmac('sha256', SECRET).update(`perangkat-sesi:${id}`).digest('hex'));
  });
});

describe('the device secret', () => {
  const request = { headers: {} } as unknown as FastifyRequest;
  const withEnv = (value: string | undefined, fn: () => void) => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = value;
    try { fn(); } finally { process.env.NODE_ENV = before; }
  };

  it('refuses to run in production without a secret, so the public dev key is never used there', () => {
    withEnv('production', () => expect(() => deviceOfRequest(request, undefined)).toThrow(/rahasia perangkat|device secret/i));
  });

  it('works in production with a secret, and without one outside production', () => {
    withEnv('production', () => expect(deviceOfRequest(request, 'a-real-secret-of-enough-length-123').hash).toMatch(/^[0-9a-f]{64}$/));
    withEnv('test', () => expect(deviceOfRequest(request, undefined).hash).toMatch(/^[0-9a-f]{64}$/));
  });
});

describe('the device cookie at sign-in', () => {
  let t: TestDatabase;
  const r = createTestRedis();
  let app: Awaited<ReturnType<typeof buildApp>>;
  let outbox: OtpDelivery[];
  let seq = 0;

  beforeAll(async () => {
    t = await createTestDatabase();
    const otp = createOtpService({
      redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix,
      deliver: async (message) => { outbox.push(message); },
    });
    app = await buildApp({ services: { db: t.app.db, otp, deviceSecret: SECRET }, allowedOrigins: [WEB] });
    await app.ready();
  });
  afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });
  beforeEach(() => { outbox = []; });

  type Cookie = { name: string; value: string; maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string };
  const phone = () => `08155${String(++seq).padStart(6, '0')}`;
  const post = (url: string, payload: object, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url, payload, headers: { origin: WEB, ...headers }, remoteAddress: `10.9.${seq}.1` });
  async function signIn(number: string, headers: Record<string, string> = {}) {
    await post('/v1/auth/otp/request', { phone: number });
    const code = outbox.filter((m) => m.to === `+62${number.slice(1)}`).at(-1)!.text.match(/\b\d{6}\b/)![0];
    return post('/v1/auth/otp/verify', { phone: number, code }, headers);
  }
  const cookieOf = (response: { cookies: object[] }, name: string) => (response.cookies as Cookie[]).find((c) => c.name === name);
  const sessionsOf = async (userId: string) => t.owner.db.select().from(s.sessions).where(eq(s.sessions.userId, userId));

  it('gives a new device a cookie that cannot be read by scripts, and keeps only its hash and a label', async () => {
    const response = await signIn(phone(), { 'user-agent': CHROME_ANDROID });
    expect(response.statusCode).toBe(200);
    const cookie = cookieOf(response, DEVICE_COOKIE)!;
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
    expect(cookie.maxAge).toBe(365 * 24 * 3600);
    const [row] = await sessionsOf(response.json().user.id);
    expect(row!.deviceHash).toBe(deviceHash(SECRET, cookie.value));
    expect(row!.deviceHash).not.toContain(cookie.value);
    expect(row!.deviceLabel).toBe('Chrome di Android');
  });

  it('recognises the same device the next time: same hash, no new cookie', async () => {
    const number = phone();
    const first = await signIn(number, { 'user-agent': CHROME_ANDROID });
    const id = cookieOf(first, DEVICE_COOKIE)!.value;
    const second = await signIn(number, { 'user-agent': CHROME_ANDROID, cookie: `${DEVICE_COOKIE}=${id}` });
    expect(cookieOf(second, DEVICE_COOKIE)).toBeUndefined();
    const rows = await sessionsOf(second.json().user.id);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((x) => x.deviceHash)).size).toBe(1);
  });

  it('does not trust a cookie of the wrong shape: it gets a new one', async () => {
    const response = await signIn(phone(), { cookie: `${DEVICE_COOKIE}=bukan-id-perangkat` });
    const fresh = cookieOf(response, DEVICE_COOKIE)!;
    expect(fresh.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('still sets the session cookie next to the device cookie', async () => {
    const response = await signIn(phone());
    expect(cookieOf(response, '__Host-bk_session')).toBeDefined();
    expect(cookieOf(response, DEVICE_COOKIE)).toBeDefined();
  });

  it('keeps the address and the raw User-Agent out of the table', async () => {
    const response = await signIn(phone(), { 'user-agent': CHROME_ANDROID });
    const [row] = await sessionsOf(response.json().user.id);
    const stored = JSON.stringify(row);
    expect(stored).not.toContain('10.9.');
    expect(stored).not.toContain('Mozilla');
  });
});

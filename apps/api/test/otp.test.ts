import { OTP_MAX_ATTEMPTS, OTP_MAX_REQUESTS_PER_HOUR, otpMessage, registrationOtpMessage } from '@bakulanku/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { OtpRateLimitedError, createOtpService, type OtpDelivery, type OtpLimits } from '../src/otp';
import { createTestRedis } from './redis';

const t = createTestRedis();
afterAll(() => t.close());

const SECRET = 'test-secret-that-is-long-enough-123456';
const PHONE = '+6281234567890';
let sent: OtpDelivery[];

function service(limits: Partial<OtpLimits> = {}) {
  return createOtpService({
    redis: t.redis, secret: SECRET, keyPrefix: `${t.prefix}${Math.random()}:`, limits,
    deliver: async (message) => { sent.push(message); },
  });
}
const lastCode = () => sent.at(-1)!.text.match(/\b\d{6}\b/)![0];
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => { sent = []; });

describe('sending a code', () => {
  it('sends six digits by WhatsApp with a warning not to share it', async () => {
    const otp = service();
    expect(await otp.request('login', PHONE)).toEqual({ resendAfterSeconds: 45, expiresInSeconds: 300 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(PHONE);
    expect(sent[0]!.text).toMatch(/\b\d{6}\b/);
    expect(sent[0]!.text).toMatch(/jangan/i);
    // One source for the wording: the shared template.
    expect(sent[0]!.text).toBe(otpMessage(lastCode(), 5));
  });

  it('words a sign-up code as a sign-up code', async () => {
    const otp = service();
    await otp.request('pendaftaran', PHONE);
    expect(sent[0]!.text).toBe(registrationOtpMessage(lastCode(), 5));
  });

  it('answers the same whoever the number belongs to', async () => {
    const otp = service();
    const answers = [await otp.request('login', PHONE), await otp.request('login', '+6285700000001')];
    expect(answers[0]).toEqual(answers[1]);
  });

  it('waits before sending again', async () => {
    const otp = service();
    await otp.request('login', PHONE);
    const error = await otp.request('login', PHONE).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OtpRateLimitedError);
    expect((error as OtpRateLimitedError).retryAfterSeconds).toBeGreaterThan(40);
    expect(sent).toHaveLength(1);
  });

  it(`sends at most ${OTP_MAX_REQUESTS_PER_HOUR} codes an hour to one number`, async () => {
    const otp = service({ resendSeconds: 0 });
    for (let i = 0; i < OTP_MAX_REQUESTS_PER_HOUR; i++) await otp.request('login', PHONE);
    const error = await otp.request('login', PHONE).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OtpRateLimitedError);
    expect((error as OtpRateLimitedError).retryAfterSeconds).toBeGreaterThan(3500);
    expect(sent).toHaveLength(OTP_MAX_REQUESTS_PER_HOUR);
    await otp.request('login', '+6285700000002');
  });

  it('a new code replaces the old one', async () => {
    const otp = service({ resendSeconds: 0 });
    await otp.request('login', PHONE);
    const first = lastCode();
    await otp.request('login', PHONE);
    if (first !== lastCode()) expect(await otp.verify('login', PHONE, first)).toMatchObject({ ok: false });
    expect(await otp.verify('login', PHONE, lastCode())).toEqual({ ok: true });
  });
});

describe('checking a code', () => {
  it('accepts the right code once', async () => {
    const otp = service();
    await otp.request('login', PHONE);
    const code = lastCode();
    expect(await otp.verify('login', PHONE, code)).toEqual({ ok: true });
    expect(await otp.verify('login', PHONE, code)).toEqual({ ok: false, reason: 'kode_tidak_berlaku' });
  });

  it('lets a new code be asked for right after a successful login, within the hourly cap', async () => {
    const otp = service();
    await otp.request('login', PHONE);
    expect(await otp.verify('login', PHONE, lastCode())).toEqual({ ok: true });
    await otp.request('login', PHONE);
    expect(sent).toHaveLength(2);
  });

  it('counts wrong codes down, then throws the code away', async () => {
    const otp = service();
    await otp.request('login', PHONE);
    const code = lastCode();
    for (let left = OTP_MAX_ATTEMPTS - 1; left > 0; left--)
      expect(await otp.verify('login', PHONE, wrong(code))).toEqual({ ok: false, reason: 'kode_salah', attemptsLeft: left });
    expect(await otp.verify('login', PHONE, wrong(code))).toEqual({ ok: false, reason: 'terlalu_banyak_percobaan' });
    expect(await otp.verify('login', PHONE, code)).toEqual({ ok: false, reason: 'kode_tidak_berlaku' });
  });

  it('cannot be raced past the attempt limit', async () => {
    const otp = service();
    await otp.request('login', PHONE);
    const code = lastCode();
    const guesses = Array.from({ length: 20 }, () => otp.verify('login', PHONE, wrong(code)));
    const results = await Promise.all(guesses);
    expect(results.filter((r) => !r.ok && r.reason === 'kode_salah')).toHaveLength(OTP_MAX_ATTEMPTS - 1);
    expect(await otp.verify('login', PHONE, code)).toMatchObject({ ok: false });
  });

  it('expires', async () => {
    const otp = service({ ttlSeconds: 1 });
    await otp.request('login', PHONE);
    await sleep(1100);
    expect(await otp.verify('login', PHONE, lastCode())).toEqual({ ok: false, reason: 'kode_tidak_berlaku' });
  });

  it('belongs to one number and one purpose', async () => {
    const otp = service();
    await otp.request('login', PHONE);
    const code = lastCode();
    expect(await otp.verify('login', '+6285700000003', code)).toMatchObject({ ok: false });
    expect(await otp.verify('pendaftaran', PHONE, code)).toMatchObject({ ok: false });
    expect(await otp.verify('login', PHONE, code)).toEqual({ ok: true });
  });

  it.each(['', '12345', '1234567', 'abcdef', ' 123456'])('refuses a malformed code %j without spending an attempt', async (bad) => {
    const otp = service();
    await otp.request('login', PHONE);
    expect(await otp.verify('login', PHONE, bad)).toEqual({ ok: false, reason: 'kode_salah', attemptsLeft: OTP_MAX_ATTEMPTS });
    expect(await otp.verify('login', PHONE, lastCode())).toEqual({ ok: true });
  });
});

describe('privacy', () => {
  it('keeps neither the number nor the code readable in Redis', async () => {
    const otp = service();
    await otp.request('login', PHONE);
    const code = lastCode();
    const keys = await t.keys();
    expect(keys.length).toBeGreaterThan(0);
    const dump = JSON.stringify(await Promise.all(keys.map(async (key) =>
      [key, (await t.redis.type(key)) === 'hash' ? await t.redis.hgetall(key) : await t.redis.get(key)])));
    for (const secret of [PHONE, PHONE.slice(1), PHONE.slice(3), code]) expect(dump).not.toContain(secret);
  });

  it('refuses a short secret', () => {
    expect(() => createOtpService({ redis: t.redis, secret: 'short', deliver: async () => {} })).toThrow();
  });
});

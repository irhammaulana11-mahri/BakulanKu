/** A failure while checking whether the device is known must never block a sign-in: the notice is lost, the login is not. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStoreWithData } from '../../../packages/db/test/fixtures';
import * as s from '../../../packages/db/src/schema';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService, type OtpDelivery } from '../src/otp';
import { createTestRedis } from './redis';

vi.mock('../src/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/session')>()),
  isNewDevice: async () => { throw new Error('database unavailable'); },
}));

const WEB = 'https://bakulanku.test';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const codes: OtpDelivery[] = [];
const notices: OtpDelivery[] = [];

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix,
    deliver: async (message) => { codes.push(message); },
  });
  app = await buildApp({
    services: { db: t.app.db, otp, deviceSecret: 'test-device-secret-long-enough-123456', webUrl: 'https://bakulanku.id', notify: async (m) => { notices.push(m); } },
    allowedOrigins: [WEB],
  });
  await app.ready();
});
afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });

describe('sign-in when the device lookup fails', () => {
  it('still signs the owner in and sends no notice', async () => {
    const marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
    const { owner } = await createStoreWithData(t.owner.db, 'lookup-fail', marketId);
    const local = `0${owner.phone.slice(3)}`;
    await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { phone: local }, headers: { origin: WEB }, remoteAddress: '10.41.0.1' });
    const code = codes.at(-1)!.text.match(/\b\d{6}\b/)![0];
    const res = await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { phone: local, code }, headers: { origin: WEB }, remoteAddress: '10.41.0.1' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.cookies.some((c) => c.name === '__Host-bk_session')).toBe(true);
    expect(notices).toEqual([]);
  });
});

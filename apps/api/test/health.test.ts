/** T28 (O-6): a monitor needs to know that the API can reach its database and Redis, not only that it runs. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createTestRedis } from './redis';

let t: TestDatabase;
const r = createTestRedis();
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => {
  await t?.drop();
  await r.close();
});

const ready = async (db: TestDatabase['app']['db'], redis: { ping: () => Promise<string> }) => {
  const otp = createOtpService({ redis: r.redis, secret: 's'.repeat(32), keyPrefix: r.prefix, deliver: async () => {} });
  const app = await buildApp({ services: { db, otp, ping: () => redis.ping() } });
  const response = await app.inject('/health/ready');
  await app.close();
  return response;
};

describe('readiness', () => {
  it('is fine when both answer', async () => {
    const response = await ready(t.app.db, r.redis);
    expect([response.statusCode, response.json()]).toEqual([200, { status: 'ok' }]);
  });

  it('says so, without details, when Redis or the database does not', async () => {
    const broken = () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:6379'));
    for (const response of [
      await ready(t.app.db, { ping: broken }),
      await ready({ execute: broken } as never, r.redis),
    ]) {
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ status: 'gangguan' });
    }
  });
});

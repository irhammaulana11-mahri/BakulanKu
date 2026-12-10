/** W-07d 3c-4: the limit and the queue behind POST /wa-settings/test, against a real Redis. */
import { WA_TEST_QUEUE } from '@bakulanku/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { createWaTestService, WA_TEST_COOLDOWN_SECONDS } from '../src/notifications';
import { createTestRedis } from './redis';

const r = createTestRedis();
const service = createWaTestService(r.redis, `${r.prefix}bull`);
const STORE = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

afterAll(async () => {
  await service.queue.obliterate({ force: true }).catch(() => undefined);
  await service.queue.close();
  await r.redis.del(`wa-uji:${STORE}`, `wa-uji:${OTHER}`);
  await r.close();
});

describe('the test service', () => {
  it('lets one test start for a store, refuses the next within the minute, and does not hold other stores back', async () => {
    expect(await service.allow(STORE)).toBe(true);
    expect(await service.allow(STORE)).toBe(false);
    expect(await service.allow(OTHER)).toBe(true);
    const ttl = await r.redis.ttl(`wa-uji:${STORE}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(WA_TEST_COOLDOWN_SECONDS);
  });

  it('lets only one of many simultaneous requests through', async () => {
    const key = '33333333-3333-4333-8333-333333333333';
    const results = await Promise.all(Array.from({ length: 10 }, () => service.allow(key)));
    expect(results.filter(Boolean)).toHaveLength(1);
    await r.redis.del(`wa-uji:${key}`);
  });

  it('puts the job on the test queue with one try only', async () => {
    await service.enqueue({ storeId: STORE, to: '+6281234562210' });
    const [job] = await service.queue.getJobs(['waiting']);
    expect(service.queue.name).toBe(WA_TEST_QUEUE);
    expect(job!.data).toEqual({ storeId: STORE, to: '+6281234562210' });
    expect(job!.opts.attempts).toBe(1);
  });
});

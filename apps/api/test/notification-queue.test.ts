/** What the API puts on the queue: the kind of message, when it stops being worth sending, and how often it is tried. */
import { NOTIFICATION_POLICY } from '@bakulanku/shared';
import { Redis } from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';
import { createNotificationQueue } from '../src/notifications';
import { createTestRedis, TEST_REDIS_URL } from './redis';

const r = createTestRedis();
const connection = new Redis(TEST_REDIS_URL, { maxRetriesPerRequest: null });
afterAll(async () => { await connection.quit(); await r.redis.quit(); });

describe('queueing a message', () => {
  it('stamps each kind with its own time limit and number of tries', async () => {
    const notifications = createNotificationQueue(connection, r.prefix.slice(0, -1));
    const before = Date.now();
    await notifications.send({ to: '+6281200000001', text: 'kode', kind: 'kode' });
    await notifications.send({ to: '+6281200000001', text: 'pesanan', kind: 'pesanan' });
    await notifications.send({ to: '+6281200000001', text: 'lain' });
    const jobs = await notifications.queue.getJobs(['waiting', 'delayed']);
    const byText = Object.fromEntries(jobs.map((j) => [j.data.text, j]));
    for (const [text, kind] of [['kode', 'kode'], ['pesanan', 'pesanan'], ['lain', 'status']] as const) {
      const job = byText[text]!;
      expect(job.data.kind).toBe(kind);
      expect(job.data.expiresAt).toBeGreaterThanOrEqual(before + NOTIFICATION_POLICY[kind].ttlSeconds * 1000);
      expect(job.opts.attempts).toBe(NOTIFICATION_POLICY[kind].attempts);
      expect(job.opts.backoff).toEqual({ type: 'custom' });
    }
    await notifications.queue.obliterate({ force: true });
    await notifications.queue.close();
  });
});

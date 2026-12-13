import { NOTIFICATION_POLICY, notificationJobOptions, WA_HEALTH_FAILURES_KEY, WA_HEALTH_GATEWAY_KEY, waHealthDayKey, WA_GATEWAY_TEST_COOLDOWN_SECONDS, NOTIFICATION_QUEUE, WA_TEST_JOB_OPTIONS, WA_TEST_QUEUE } from '@bakulanku/shared';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { OtpDelivery } from './otp';

/** Fills the queue the worker drains. Retry, expiry and cleanup rules live in NOTIFICATION_POLICY and notificationJobOptions. */
export function createNotificationQueue(connection: Redis, prefix?: string) {
  const queue = new Queue(NOTIFICATION_QUEUE, { connection, prefix });
  return {
    queue,
    send: async ({ kind = 'status', ...message }: OtpDelivery) => {
      const expiresAt = Date.now() + NOTIFICATION_POLICY[kind].ttlSeconds * 1000;
      await queue.add('teks', { ...message, kind, expiresAt }, notificationJobOptions(kind));
    },
  };
}

/** What the route for testing a store's own WhatsApp session needs: a queue the worker drains, and a limit per store. */
export interface WaTestService {
  enqueue: (job: { storeId: string; to: string }) => Promise<void>;
  /** True when this store may start a test now. At most one a minute per store, so the route cannot be used to send messages in bulk. */
  allow: (storeId: string) => Promise<boolean>;
  /** The same for a platform gateway (admin page), tested by sending one message to the admin's own number. */
  enqueueGateway: (job: { gateway: string; to: string }) => Promise<void>;
  /** At most one a minute per gateway. */
  allowGateway: (gateway: string) => Promise<boolean>;
}

export const WA_TEST_COOLDOWN_SECONDS = 60;

export function createWaTestService(connection: Redis, prefix?: string): WaTestService & { queue: Queue } {
  const queue = new Queue(WA_TEST_QUEUE, { connection, prefix, defaultJobOptions: WA_TEST_JOB_OPTIONS });
  return {
    queue,
    enqueue: async (job) => { await queue.add('uji', job); },
    allow: async (storeId) => (await connection.set(`wa-uji:${storeId}`, '1', 'EX', WA_TEST_COOLDOWN_SECONDS, 'NX')) === 'OK',
    enqueueGateway: async (job) => { await queue.add('uji-gateway', job); },
    allowGateway: async (gateway) => (await connection.set(`wa-uji-gateway:${gateway}`, '1', 'EX', WA_GATEWAY_TEST_COOLDOWN_SECONDS, 'NX')) === 'OK',
  };
}

/** Reads what the worker noted about the gateway (see `createWaReporter` in the worker): a state and the counts of today. */
export function createWaHealthReader(redis: Redis, prefix = '') {
  return async (now: Date) => {
    const raw = await redis.get(prefix + WA_HEALTH_GATEWAY_KEY);
    const today = await redis.hgetall(prefix + waHealthDayKey(new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10)));
    const seen = raw ? (JSON.parse(raw) as { state: 'ok' | 'terputus'; since: number }) : null;
    return {
      state: seen?.state ?? ('belum_ada' as const),
      since: seen ? new Date(seen.since).toISOString() : null,
      sentToday: Number(today.terkirim ?? 0), failedToday: Number(today.gagal ?? 0),
    };
  };
}

/** Reads the list of messages the worker gave up on. Each entry is a time, a kind, a store id and a code. */
export function createWaFailuresReader(redis: Redis, prefix = '') {
  return async (): Promise<{ at: number; kind: string | null; storeId: string | null; reason: string }[]> =>
    (await redis.lrange(prefix + WA_HEALTH_FAILURES_KEY, 0, -1)).flatMap((raw) => {
      try { return [JSON.parse(raw)]; } catch { return []; }
    });
}

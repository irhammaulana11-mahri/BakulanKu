import { NOTIFICATION_JOB_OPTIONS, WA_GATEWAY_TEST_COOLDOWN_SECONDS, NOTIFICATION_QUEUE, WA_TEST_JOB_OPTIONS, WA_TEST_QUEUE } from '@bakulanku/shared';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { OtpDelivery } from './otp';

/** Fills the queue the worker drains. Retry and cleanup rules live in NOTIFICATION_JOB_OPTIONS. */
export function createNotificationQueue(connection: Redis) {
  const queue = new Queue(NOTIFICATION_QUEUE, { connection, defaultJobOptions: NOTIFICATION_JOB_OPTIONS });
  return {
    queue,
    send: async (message: OtpDelivery) => {
      await queue.add('teks', message);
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

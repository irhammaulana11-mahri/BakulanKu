import { NOTIFICATION_JOB_OPTIONS, NOTIFICATION_QUEUE } from '@bakulanku/shared';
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

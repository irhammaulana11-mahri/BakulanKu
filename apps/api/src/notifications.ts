import { NOTIFICATION_QUEUE } from '@bakulanku/shared';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { OtpDelivery } from './otp';

/**
 * Jobs carry phone numbers and message text, so they leave Redis soon: on success at once,
 * on failure after ten minutes (an OTP is useless by then anyway).
 */
export function createNotificationQueue(connection: Redis) {
  const queue = new Queue(NOTIFICATION_QUEUE, {
    connection,
    defaultJobOptions: {
      attempts: 3, backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: true, removeOnFail: { age: 600 },
    },
  });
  return {
    queue,
    send: async (message: OtpDelivery) => {
      await queue.add('teks', message);
    },
  };
}

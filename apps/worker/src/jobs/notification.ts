import { NOTIFICATION_QUEUE, phoneSchema } from '@bakulanku/shared';
import type { WhatsAppSender } from '@bakulanku/wa';
import { UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { z } from 'zod';

export { NOTIFICATION_QUEUE };

export const notificationJobSchema = z.object({ to: phoneSchema, text: z.string().min(1).max(4096) });

/**
 * Sends one queued message. Bad data and errors the provider marks as final skip the remaining retries.
 * Thrown messages never include the job data: they end up in logs and in Redis.
 */
export async function handleNotification(data: unknown, sender: WhatsAppSender, idempotencyKey?: string): Promise<void> {
  const parsed = notificationJobSchema.safeParse(data);
  if (!parsed.success) throw new UnrecoverableError('Invalid notification job data');
  try {
    await sender.sendText({ ...parsed.data, idempotencyKey });
  } catch (error) {
    if (error instanceof Error && (error as { retryable?: unknown }).retryable === false) {
      throw new UnrecoverableError(`${error.name}: ${error.message}`);
    }
    throw error;
  }
}

export interface NotificationWorkerOptions {
  connection: Redis;
  sender: WhatsAppSender;
  prefix?: string;
  log?: (line: string) => void;
}

export function createNotificationWorker({ connection, sender, prefix, log = console.error }: NotificationWorkerOptions) {
  const worker = new Worker(
    NOTIFICATION_QUEUE,
    // The job id is stable across retries, so the provider can drop a repeat of a message it already took.
    (job) => handleNotification(job.data, sender, `bakulanku-notif-${job.id}`),
    { connection, prefix, concurrency: 1 },
  );
  // Log ids only: job data holds phone numbers and message text.
  worker.on('failed', (job, error) => {
    const attempts = job ? `${job.attemptsMade}/${job.opts.attempts ?? 1}` : '?';
    log(`[${NOTIFICATION_QUEUE}] job ${job?.id} failed (attempt ${attempts}): ${error.name}: ${error.message}`);
  });
  return worker;
}

import { NOTIFICATION_QUEUE, phoneSchema } from '@bakulanku/shared';
import type { WhatsAppSender } from '@bakulanku/wa';
import { UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { isFinalRefusal, StoreSenderConfigurationError, type StoreSenders } from '../store-sender';

export { NOTIFICATION_QUEUE };

/** `storeId` says whose message it is: the store's own session sends it when it has a working one. System messages carry none. */
export const notificationJobSchema = z.object({ to: phoneSchema, text: z.string().min(1).max(4096), storeId: z.uuid().optional() });

/**
 * Sends one queued message. Bad data and errors the provider marks as final skip the remaining retries.
 * Thrown messages never include the job data: they end up in logs and in Redis.
 */
export async function handleNotification(
  data: unknown, sender: WhatsAppSender, idempotencyKey?: string, stores?: StoreSenders,
): Promise<void> {
  const parsed = notificationJobSchema.safeParse(data);
  if (!parsed.success) throw new UnrecoverableError('Invalid notification job data');
  const { storeId, ...message } = parsed.data;
  // The store's own session sends only once a test has shown it works. Without one, or before that, the platform's does.
  // A fault of ours (no private key, a sealed value that does not open) will not pass on a retry: stop, and say what it is.
  // Note: a retry looks the status up again, so if the store's session went to `gagal` between two tries, the retry goes
  // through the platform's session. The jobs run one at a time and a repeat carries the same key, so this is rare and bounded.
  const session = storeId && stores
    ? await stores.open(storeId, { connectedOnly: true }).catch((error: unknown) => {
      if (error instanceof StoreSenderConfigurationError) throw new UnrecoverableError(`${error.name}: ${error.message}`);
      throw error;
    })
    : undefined;
  try {
    await (session?.sender ?? sender).sendText({ ...message, idempotencyKey });
  } catch (error) {
    if (session && isFinalRefusal(error)) {
      // The key is no good (revoked, wrong). Mark it so the owner sees it. The message is NOT handed to the platform's
      // session: the owner chose their own, and buyers' data does not travel by a path they did not pick.
      await session.markFailed();
    }
    if (error instanceof Error && (error as { retryable?: unknown }).retryable === false) {
      throw new UnrecoverableError(`${error.name}: ${error.message}`);
    }
    throw error;
  }
}

export interface NotificationWorkerOptions {
  connection: Redis;
  sender: WhatsAppSender;
  stores?: StoreSenders;
  prefix?: string;
  log?: (line: string) => void;
}

export function createNotificationWorker({ connection, sender, stores, prefix, log = console.error }: NotificationWorkerOptions) {
  const worker = new Worker(
    NOTIFICATION_QUEUE,
    // The job id is stable across retries, so the provider can drop a repeat of a message it already took.
    (job) => handleNotification(job.data, sender, `bakulanku-notif-${job.id}`, stores),
    { connection, prefix, concurrency: 1 },
  );
  // Log ids only: job data holds phone numbers and message text.
  worker.on('failed', (job, error) => {
    const attempts = job ? `${job.attemptsMade}/${job.opts.attempts ?? 1}` : '?';
    log(`[${NOTIFICATION_QUEUE}] job ${job?.id} failed (attempt ${attempts}): ${error.name}: ${error.message}`);
  });
  return worker;
}

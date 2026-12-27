import { NOTIFICATION_KINDS, NOTIFICATION_QUEUE, notificationBackoffMs, phoneSchema } from '@bakulanku/shared';
import type { WhatsAppSender } from '@bakulanku/wa';
import { UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { isFinalRefusal, StoreSenderConfigurationError, type StoreSenders } from '../store-sender';

export { NOTIFICATION_QUEUE };

/** `storeId` says whose message it is: the store's own session sends it when it has a working one. System messages carry none. */
export const notificationJobSchema = z.object({
  to: phoneSchema, text: z.string().min(1).max(4096), storeId: z.uuid().optional(),
  /** What kind of message it is, and until when it is worth sending (epoch ms). Jobs made before these existed carry neither. */
  kind: z.enum(NOTIFICATION_KINDS).optional(), expiresAt: z.number().int().optional(),
  /** The order the message is about: its outcome is noted on the order, so the merchant can see a message that did not arrive. */
  orderId: z.uuid().optional(),
});

/**
 * Sends one queued message. Bad data and errors the provider marks as final skip the remaining retries.
 * Thrown messages never include the job data: they end up in logs and in Redis.
 */
export async function handleNotification(
  data: unknown, sender: WhatsAppSender, idempotencyKey?: string, stores?: StoreSenders,
): Promise<void> {
  const parsed = notificationJobSchema.safeParse(data);
  if (!parsed.success) throw new UnrecoverableError('Invalid notification job data');
  const { storeId, expiresAt, to, text } = parsed.data; // `kind` and `orderId` are not for the provider
  const message = { to, text };
  // Too late to be of use (a code that expired, a link of an order that lapsed): not sent, and not tried again.
  if (expiresAt !== undefined && Date.now() > expiresAt) throw new UnrecoverableError('Notification expired before it could be sent');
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
      // Said apart from the gateway: a number WhatsApp does not know is no sign that the gateway is down; a refused key is.
      throw Object.assign(new UnrecoverableError(`${error.name}: ${error.message}`), { gatewayFault: isGatewayFault(error) });
    }
    throw error;
  }
}

/** Whether a failed send says something about the gateway. A refusal that is about the recipient or the request does not. */
export function isGatewayFault(error: unknown): boolean {
  const { retryable, status } = (error ?? {}) as { retryable?: unknown; status?: unknown };
  return retryable === false ? status === 401 || status === 403 : true;
}

export interface NotificationWorkerOptions {
  connection: Redis;
  sender: WhatsAppSender;
  stores?: StoreSenders;
  prefix?: string;
  log?: (line: string) => void;
  /** Told how each try ended, for the order's status and the admin's view of the gateway. Must not throw: a note is not worth a lost message. */
  report?: (result: NotificationResult) => Promise<void>;
}

export interface NotificationResult {
  ok: boolean;
  orderId?: string;
  /** False for a message that was too late or badly made: nothing to say about the gateway. */
  gatewayFault: boolean;
  /** True once no more tries will follow. */
  final: boolean;
  /** For the admin's list of failures: what kind of message, for which store, and why it failed (a code, never a text). */
  kind?: string;
  storeId?: string;
  reason?: string;
}

/** A short code for a failure: the gateway's own code where it gave one. It never carries the message, which may hold a number. */
export function failureReason(error: unknown): string {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown };
  if (error instanceof Error && /expired/.test(error.message)) return 'EXPIRED';
  return typeof code === 'string' ? code : typeof name === 'string' ? name : 'ERROR';
}

export function createNotificationWorker({ connection, sender, stores, prefix, log = console.error, report }: NotificationWorkerOptions) {
  const worker = new Worker(
    NOTIFICATION_QUEUE,
    // Stable across retries, so the provider can drop a repeat of a message it already took. The job id alone is not unique:
    // it restarts at 1 after a flushed Redis, and WAZAP refuses a key it has seen with other content (422 IDEMPOTENCY_CONFLICT).
    // The time the job was made (also stable across retries) keeps a new job from meeting an old key.
    (job) => handleNotification(job.data, sender, `bakulanku-notif-${job.id}-${job.timestamp}`, stores),
    {
      connection, prefix, concurrency: 1,
      // A gateway that is down is tried again every minute at most (see NOTIFICATION_POLICY for how long, by kind of message).
      settings: { backoffStrategy: (attemptsMade) => notificationBackoffMs(attemptsMade) },
    },
  );
  // Log ids only: job data holds phone numbers and message text.
  worker.on('failed', (job, error) => {
    const attempts = job ? `${job.attemptsMade}/${job.opts.attempts ?? 1}` : '?';
    log(`[${NOTIFICATION_QUEUE}] job ${job?.id} failed (attempt ${attempts}): ${error.name}: ${error.message}`);
  });
  const field = (data: unknown, key: 'orderId' | 'storeId' | 'kind') => {
    const value = (data as Record<string, unknown> | undefined)?.[key];
    return typeof value === 'string' ? value : undefined;
  };
  const orderOf = (data: unknown) => field(data, 'orderId');
  const note = (result: NotificationResult) => report?.(result).catch(() => log(`[${NOTIFICATION_QUEUE}] result was not noted`));
  worker.on('completed', (job) => { void note({ ok: true, orderId: orderOf(job.data), gatewayFault: false, final: true }); });
  worker.on('failed', (job, error) => {
    const lapsed = /expired|Invalid notification/.test(error.message);
    const final = !job || error.name === 'UnrecoverableError' || job.attemptsMade >= (job.opts.attempts ?? 1);
    const faulty = !lapsed && (error as { gatewayFault?: unknown }).gatewayFault !== false;
    void note({
      ok: false, orderId: job ? orderOf(job.data) : undefined, gatewayFault: faulty, final,
      kind: field(job?.data, 'kind'), storeId: field(job?.data, 'storeId'), reason: failureReason(error),
    });
  });
  return worker;
}

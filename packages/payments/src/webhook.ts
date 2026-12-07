import type { PaymentEvent } from './types';

export interface WebhookEventStore {
  /** Atomically records the event. Returns false if it was already recorded. */
  claim(provider: string, eventId: string): Promise<boolean>;
  /** Forgets a claim so the gateway's retry is processed. */
  release(provider: string, eventId: string): Promise<void>;
}

/**
 * Runs `apply` at most once per event. The database-backed store (phase 2) must claim
 * inside the same transaction as `apply`, so a crash cannot leave a claimed, unapplied event.
 */
export async function processWebhook(
  provider: string,
  event: PaymentEvent,
  store: WebhookEventStore,
  apply: (event: PaymentEvent) => Promise<void>,
): Promise<'processed' | 'duplicate'> {
  if (!(await store.claim(provider, event.eventId))) return 'duplicate';
  try {
    await apply(event);
  } catch (error) {
    await store.release(provider, event.eventId);
    throw error;
  }
  return 'processed';
}

/** For tests only. */
export class InMemoryWebhookEventStore implements WebhookEventStore {
  private readonly seen = new Set<string>();
  async claim(provider: string, eventId: string): Promise<boolean> {
    const key = `${provider}:${eventId}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    return true;
  }
  async release(provider: string, eventId: string): Promise<void> {
    this.seen.delete(`${provider}:${eventId}`);
  }
}

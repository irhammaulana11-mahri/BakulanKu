/** What anonymous ordering needs besides the database: the tracking link secret and a per-number limit. */
import { createHmac } from 'node:crypto';
import { CONFIRMATION_RESEND_MAX, CONFIRMATION_RESEND_WAIT_SECONDS } from '@bakulanku/shared';
import type { Redis } from 'ioredis';

export interface OrderGateOptions {
  redis: Redis;
  /** At least 32 characters. */
  secret: string;
  keyPrefix?: string;
  maxPerHour?: number;
}

export const ORDERS_PER_PHONE_PER_HOUR = 5;
export const PICKUP_CODE_ATTEMPTS = 5;
/** Wrong order-code lookups for one phone number in an hour, before the lookup is closed for it. */
export const LOOKUP_ATTEMPTS_PER_HOUR = 10;
export const PICKUP_LOCK_SECONDS = 15 * 60;

export function createOrderGate({ redis, secret, keyPrefix = 'pesan:', maxPerHour = ORDERS_PER_PHONE_PER_HOUR }: OrderGateOptions) {
  if (secret.length < 32) throw new Error('The order secret must be at least 32 characters');
  const hmac = (value: string) => createHmac('sha256', secret).update(value).digest('base64url');

  return {
    /**
     * Derived, not random: a retry with the same Idempotency-Key must get the same link back,
     * while the database keeps only the hash of it.
     */
    tokenFor: (storeId: string, idempotencyKey: string) => hmac(`order-link:${storeId}:${idempotencyKey}`),
    /**
     * The proof that a buyer reads the WhatsApp of the number: it is sent only in that message, never in the answer that made the order
     * (whoever makes an order gets its link back, so the link alone cannot prove the number).
     */
    confirmTokenFor: (storeId: string, idempotencyKey: string) => hmac(`order-confirm:${storeId}:${idempotencyKey}`),
    /** Counts one attempt; Redis holds a hash of the number, never the number itself. */
    async allow(phone: string): Promise<boolean> {
      const key = `${keyPrefix}${hmac(`order-phone:${phone}`)}`;
      const results = await redis.multi().incr(key).expire(key, 3600, 'NX').exec();
      return Number(results![0]![1]) <= maxPerHour;
    },
    /**
     * Counts a pickup-code attempt before it is checked, so parallel guesses cannot slip through.
     * False once the store has had too many wrong codes in a row; it opens again after a while.
     */
    async tryPickupCode(storeId: string): Promise<boolean> {
      const key = `${keyPrefix}code:${storeId}`;
      const results = await redis.multi().incr(key).expire(key, PICKUP_LOCK_SECONDS, 'NX').exec();
      return Number(results![0]![1]) <= PICKUP_CODE_ATTEMPTS;
    },
    /**
     * Counts a lookup before it is answered, so parallel guesses cannot slip through; a right answer gives the try back
     * (`lookupWasRight`). Redis holds a hash of the number. False once there were too many wrong tries in an hour.
     */
    async tryLookup(phone: string): Promise<boolean> {
      const key = `${keyPrefix}${hmac(`lookup-phone:${phone}`)}`;
      const results = await redis.multi().incr(key).expire(key, 3600, 'NX').exec();
      return Number(results![0]![1]) <= LOOKUP_ATTEMPTS_PER_HOUR;
    },
    async lookupWasRight(phone: string): Promise<void> {
      await redis.decr(`${keyPrefix}${hmac(`lookup-phone:${phone}`)}`);
    },
    /**
     * Asking for the confirmation message of an order again: one a minute, a few in all. Counted before it is sent, so parallel asks
     * cannot slip through. `wait` is the seconds until the next ask; `remaining` how many asks are left after this one.
     */
    async allowResend(orderId: string): Promise<{ ok: true; remaining: number } | { ok: false; wait: number; remaining: number }> {
      const wait = `${keyPrefix}resend-wait:${orderId}`;
      const count = `${keyPrefix}resend-count:${orderId}`;
      if ((await redis.set(wait, '1', 'EX', CONFIRMATION_RESEND_WAIT_SECONDS, 'NX')) !== 'OK') {
        return { ok: false, wait: Math.max(await redis.ttl(wait), 1), remaining: Math.max(CONFIRMATION_RESEND_MAX - Number(await redis.get(count) ?? 0), 0) };
      }
      const results = await redis.multi().incr(count).expire(count, 3600, 'NX').exec();
      const used = Number(results![0]![1]);
      if (used > CONFIRMATION_RESEND_MAX) {
        await redis.decr(count);
        return { ok: false, wait: 3600, remaining: 0 };
      }
      return { ok: true, remaining: CONFIRMATION_RESEND_MAX - used };
    },
    async pickupCodeWasRight(storeId: string): Promise<void> {
      await redis.del(`${keyPrefix}code:${storeId}`);
    },
  };
}
export type OrderGate = ReturnType<typeof createOrderGate>;

/** What anonymous ordering needs besides the database: the tracking link secret and a per-number limit. */
import { createHmac } from 'node:crypto';
import type { Redis } from 'ioredis';

export interface OrderGateOptions {
  redis: Redis;
  /** At least 32 characters. */
  secret: string;
  keyPrefix?: string;
  maxPerHour?: number;
}

export const ORDERS_PER_PHONE_PER_HOUR = 5;

export function createOrderGate({ redis, secret, keyPrefix = 'pesan:', maxPerHour = ORDERS_PER_PHONE_PER_HOUR }: OrderGateOptions) {
  if (secret.length < 32) throw new Error('The order secret must be at least 32 characters');
  const hmac = (value: string) => createHmac('sha256', secret).update(value).digest('base64url');

  return {
    /**
     * Derived, not random: a retry with the same Idempotency-Key must get the same link back,
     * while the database keeps only the hash of it.
     */
    tokenFor: (storeId: string, idempotencyKey: string) => hmac(`order-link:${storeId}:${idempotencyKey}`),
    /** Counts one attempt; Redis holds a hash of the number, never the number itself. */
    async allow(phone: string): Promise<boolean> {
      const key = `${keyPrefix}${hmac(`order-phone:${phone}`)}`;
      const results = await redis.multi().incr(key).expire(key, 3600, 'NX').exec();
      return Number(results![0]![1]) <= maxPerHour;
    },
  };
}
export type OrderGate = ReturnType<typeof createOrderGate>;

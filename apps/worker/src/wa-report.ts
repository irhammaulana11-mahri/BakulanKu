/**
 * Notes how a WhatsApp message ended: on the order (so the merchant can send it again) and in Redis (so the admin sees a gateway
 * that is down). Only outcomes and counts are kept, never the number or the text (rule 10).
 */
import { sql } from 'drizzle-orm';
import type { Database } from '@bakulanku/db';
import { WA_HEALTH_GATEWAY_KEY, waHealthDayKey } from '@bakulanku/shared';
import type { Redis } from 'ioredis';
import type { NotificationResult } from './jobs/notification';

/** The day in WIB, as the admin's first page counts it. */
export const wibDay = (now: Date) => new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

export function createWaReporter({ db, redis, now = () => new Date(), prefix = '' }: { db: Database; redis: Redis; now?: () => Date; prefix?: string }) {
  return async (result: NotificationResult): Promise<void> => {
    const at = now();
    if (result.gatewayFault || result.ok) {
      // The state follows every try, so a gateway that went down shows at the first failure; the counts only the last try of a message.
      if (result.final) {
        const day = prefix + waHealthDayKey(wibDay(at));
        await redis.multi().hincrby(day, result.ok ? 'terkirim' : 'gagal', 1).expire(day, 3 * 24 * 3600).exec();
      }
      const current = await redis.get(prefix + WA_HEALTH_GATEWAY_KEY);
      const before = current ? (JSON.parse(current) as { state: string; since: number }) : null;
      const state = result.ok ? 'ok' : 'terputus';
      // `since` is when it went from one state to the other, not the time of the last try.
      const since = before?.state === state ? before.since : at.getTime();
      await redis.set(prefix + WA_HEALTH_GATEWAY_KEY, JSON.stringify({ state, since }), 'EX', 24 * 3600);
    }
    // Noted on the order only when no more tries follow: a message still being tried is not "not delivered" yet.
    if (result.orderId && result.final) await db.execute(sql`select catat_pesan_wa_pesanan(${result.orderId}, ${result.ok})`);
  };
}

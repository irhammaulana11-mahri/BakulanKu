/** What the worker notes about WhatsApp sending: the outcome on the order, and the state of the gateway for the admin. Never a number or a text. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WA_HEALTH_FAILURES_KEY, WA_HEALTH_GATEWAY_KEY, waHealthDayKey } from '@bakulanku/shared';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { createWaReporter } from '../src/wa-report';

let t: TestDatabase;
let storeId: string;
const redis = new Redis(process.env.TEST_REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: null });
const prefix = `test:${randomUUID()}:`;
const NOW = new Date('2026-12-13T03:00:00Z'); // 10:00 WIB, 13 December
beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  storeId = (await createStoreWithData(t.owner.db, 'wa-report', market.id)).storeId;
});
afterAll(async () => {
  const keys = await redis.keys(`${prefix}*`);
  if (keys.length) await redis.del(...keys);
  await redis.quit();
  await t?.drop();
});

const makeOrder = async () => (await t.owner.db.insert(s.orders).values({
  storeId, buyerName: 'Rina', buyerPhone: '+6281299911111', source: 'web', estimatedTotal: 1000, trackingTokenHash: randomUUID(),
}).returning())[0]!;
const statusOf = async (id: string) => (await t.owner.db.select().from(s.orders).where(eq(s.orders.id, id)))[0]!.waMessageStatus;

describe('noting how a message ended', () => {
  it('writes the outcome on the order only when no more tries follow', async () => {
    const report = createWaReporter({ db: t.app.db, redis, prefix, now: () => NOW });
    const order = await makeOrder();
    await report({ ok: false, orderId: order.id, gatewayFault: true, final: false });
    expect(await statusOf(order.id)).toBeNull();
    await report({ ok: false, orderId: order.id, gatewayFault: true, final: true });
    expect(await statusOf(order.id)).toBe('gagal');
    await report({ ok: true, orderId: order.id, gatewayFault: false, final: true });
    expect(await statusOf(order.id)).toBe('terkirim');
  });

  it('keeps the state of the gateway and today’s counts, and says since when it is down', async () => {
    const at = { now: NOW };
    const report = createWaReporter({ db: t.app.db, redis, prefix, now: () => at.now });
    await report({ ok: true, gatewayFault: false, final: true });
    const first = JSON.parse((await redis.get(prefix + WA_HEALTH_GATEWAY_KEY))!);
    expect(first).toEqual({ state: 'ok', since: NOW.getTime() });

    at.now = new Date(NOW.getTime() + 60_000);
    await report({ ok: false, gatewayFault: true, final: false });
    at.now = new Date(NOW.getTime() + 120_000);
    await report({ ok: false, gatewayFault: true, final: true });
    // Down since the first failure, not since the last one.
    expect(JSON.parse((await redis.get(prefix + WA_HEALTH_GATEWAY_KEY))!)).toEqual({ state: 'terputus', since: NOW.getTime() + 60_000 });
    // A message that was too late says nothing about the gateway.
    await report({ ok: false, gatewayFault: false, final: true });
    const day = await redis.hgetall(prefix + waHealthDayKey('2026-12-13'));
    // Two from the test above (one each), one more of each here; the late message counts for nothing.
    expect(day).toEqual({ terkirim: '2', gagal: '2' });
    expect(JSON.stringify([...(await redis.keys(`${prefix}*`))])).not.toMatch(/\+?62\d{8,}/);
  });

  it('lists a message that was given up on with its kind, store and a code, newest first and not for one still being tried', async () => {
    const report = createWaReporter({ db: t.app.db, redis, prefix, now: () => NOW });
    const before = await redis.llen(prefix + WA_HEALTH_FAILURES_KEY);
    await report({ ok: false, gatewayFault: true, final: false, kind: 'pesanan', storeId, reason: 'SESSION_UNAVAILABLE' });
    expect(await redis.llen(prefix + WA_HEALTH_FAILURES_KEY)).toBe(before);
    await report({ ok: false, gatewayFault: true, final: true, kind: 'pesanan', storeId, reason: 'SESSION_UNAVAILABLE' });
    await report({ ok: false, gatewayFault: false, final: true, kind: 'kode', reason: 'INVALID_NUMBER' });
    const [newest, older] = (await redis.lrange(prefix + WA_HEALTH_FAILURES_KEY, 0, 1)).map((x) => JSON.parse(x));
    expect(newest).toEqual({ at: NOW.getTime(), kind: 'kode', storeId: null, reason: 'INVALID_NUMBER' });
    expect(older).toEqual({ at: NOW.getTime(), kind: 'pesanan', storeId, reason: 'SESSION_UNAVAILABLE' });
  });
});

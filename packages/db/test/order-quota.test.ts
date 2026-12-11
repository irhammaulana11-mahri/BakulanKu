/** T17: buyers may learn only whether a store can take another order, never its plan or counts. */
import { randomUUID } from 'node:crypto';
import { limitsFor, type Plan } from '@bakulanku/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import { storeCanTakeOrder } from '../src/order-quota';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let marketId: string;
// 7 Dec 2026 12:00 in Jakarta.
const NOW = new Date('2026-12-07T05:00:00Z');

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  marketId = market!.id;
});
afterAll(async () => t?.drop());

let n = 0;
async function store(plan: Plan = 'pemula', trialEndsAt: Date | null = null) {
  const created = await createStoreWithData(t.owner.db, `kuota-${n++}`, marketId);
  await t.owner.db.update(s.subscriptions).set({ plan, trialEndsAt }).where(eq(s.subscriptions.storeId, created.storeId));
  // The fixture's own order would otherwise count.
  await t.owner.db.update(s.orders).set({ createdAt: new Date('2026-01-01T00:00:00Z') })
    .where(eq(s.orders.storeId, created.storeId));
  return created.storeId;
}

type Extra = Partial<typeof s.orders.$inferInsert>;
const orders = (storeId: string, count: number, extra: Extra = {}) => t.owner.db.insert(s.orders).values(
  Array.from({ length: count }, () => ({
    storeId, buyerName: 'Rina', buyerPhone: '+6281200000996', source: 'web' as const, estimatedTotal: 1000,
    trackingTokenHash: randomUUID(), createdAt: NOW, ...extra,
  })),
);

const can = (storeId: string, now = NOW) => withContext(t.app.db, {}, (tx) => storeCanTakeOrder(tx, storeId, now));

describe('monthly order quota', () => {
  it('lets Pemula take the 100th order but not the 101st', async () => {
    const id = await store();
    await orders(id, 99);
    expect(await can(id)).toBe(true);
    await orders(id, 1);
    expect(await can(id)).toBe(false);
  });

  it('has no limit on Pedagang and Juragan, and during the Pedagang trial', async () => {
    for (const [plan, trial] of [['pedagang', null], ['juragan', null], ['pemula', new Date('2026-12-30T00:00:00Z')]] as const) {
      const id = await store(plan, trial);
      await orders(id, 101);
      expect(await can(id), plan).toBe(true);
      expect(limitsFor({ plan, trialEndsAt: trial }, NOW).ordersPerMonth).toBeNull();
    }
  });

  it('applies the limit again once the trial is over', async () => {
    const id = await store('pemula', new Date('2026-12-06T00:00:00Z'));
    await orders(id, 100);
    expect(await can(id)).toBe(false);
  });

  it('counts the month in the store’s own time zone', async () => {
    const id = await store();
    // 30 Nov 23:30 in Jakarta is already last month; 1 Dec 00:30 is this month.
    await orders(id, 100, { createdAt: new Date('2026-11-30T16:30:00Z') });
    expect(await can(id)).toBe(true);
    await orders(id, 100, { createdAt: new Date('2026-11-30T17:30:00Z') });
    expect(await can(id)).toBe(false);
    expect(await can(id, new Date('2027-01-05T05:00:00Z'))).toBe(true);
  });

  it('does not count cancelled orders, but counts sales at the stall with the online orders', async () => {
    const id = await store();
    await orders(id, 100, { status: 'dibatalkan' });
    await orders(id, 50, { source: 'kasir' });
    await orders(id, 49);
    expect(await can(id)).toBe(true);
    await orders(id, 1, { source: 'kasir' });
    expect(await can(id)).toBe(false);
  });

  it('says no for an inactive or unknown store', async () => {
    const id = await store('juragan');
    await t.owner.db.update(s.stores).set({ status: 'nonaktif' }).where(eq(s.stores.id, id));
    expect(await can(id)).toBe(false);
    expect(await can(randomUUID())).toBe(false);
  });

  it('gives a buyer a yes or no only: the subscription stays unreadable', async () => {
    const id = await store();
    const result = await withContext(t.app.db, {}, async (tx) => ({
      answer: await storeCanTakeOrder(tx, id, NOW),
      subscriptions: await tx.select().from(s.subscriptions),
      orders: await tx.select().from(s.orders),
    }));
    expect(result).toEqual({ answer: true, subscriptions: [], orders: [] });
  });

  it('makes two orders for the last place wait for each other', async () => {
    const id = await store();
    await orders(id, 99);
    const place = () => withContext(t.app.db, {}, async (tx) => {
      if (!(await storeCanTakeOrder(tx, id, NOW))) return false;
      await tx.execute(sql`select pg_sleep(0.2)`);
      const token = randomUUID();
      await tx.execute(sql`select set_config('app.token_lacak_hash', ${token}, true)`);
      await tx.insert(s.orders).values({
        storeId: id, buyerName: 'Rina', buyerPhone: '+6281200000996', source: 'web', estimatedTotal: 1000,
        trackingTokenHash: token, createdAt: NOW,
      });
      return true;
    });
    expect((await Promise.all([place(), place(), place()])).filter(Boolean)).toHaveLength(1);
  });
});

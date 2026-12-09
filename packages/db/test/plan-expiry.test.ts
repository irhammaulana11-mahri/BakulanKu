/**
 * W-07d stage 2: the plan rule lives twice, in `effectivePlan()` (TypeScript) and in `toko_bisa_terima_pesanan` (SQL).
 * This test asks the database which plan applies and compares it with `effectivePlan()` over a table of cases, so the
 * two cannot drift apart. The SQL function only answers yes/no, so a plan is read from it with three probes: give one
 * plan no limit (NULL) and the others none (0), and the answer is yes only when that plan is the one that applies.
 */
import { randomUUID } from 'node:crypto';
import { effectivePlan, graceEndsAt, PLANS, type Plan } from '@bakulanku/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import { storeCanTakeOrder } from '../src/order-quota';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let marketId: string;
const END = new Date('2026-12-01T00:00:00Z');
const day = 86_400_000;
const at = (days: number) => new Date(END.getTime() + days * day);

beforeAll(async () => {
  t = await createTestDatabase();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
});
afterAll(async () => t?.drop());

let n = 0;
async function store(plan: Plan, periodEndsAt: Date | null, trialEndsAt: Date | null) {
  const created = await createStoreWithData(t.owner.db, `masa-${n++}`, marketId);
  await t.owner.db.update(s.subscriptions).set({ plan, currentPeriodEndsAt: periodEndsAt, trialEndsAt })
    .where(eq(s.subscriptions.storeId, created.storeId));
  return created.storeId;
}

/** The plan the database applies, read with three probes. */
async function planInDatabase(storeId: string, now: Date): Promise<Plan | 'none'> {
  const found: Plan[] = [];
  for (const probe of PLANS) {
    const limits = PLANS.map((plan) => (plan === probe ? null : 0));
    const result = await t.owner.db.execute(sql`select toko_bisa_terima_pesanan(${storeId}::uuid, ${now.toISOString()}::timestamptz,
      ${limits[0]}::int, ${limits[1]}::int, ${limits[2]}::int) as ok`);
    if ((result.rows[0] as { ok: boolean }).ok) found.push(probe);
  }
  return found.length === 1 ? found[0]! : 'none';
}

const CASES: { name: string; plan: Plan; period: Date | null; trial: Date | null; now: Date }[] = [];
for (const plan of PLANS) {
  for (const period of [null, END] as const) {
    for (const trial of [null, at(30)] as const) {
      for (const offset of [-5, 0, 9, 10, 11, 100]) {
        const grace = Math.abs(offset - 10) < 1 ? ` (${offset === 10 ? 'at the end of the grace' : 'near it'})` : '';
        CASES.push({
          name: `${plan}, period ${period ? 'ends' : 'open'}, trial ${trial ? 'running' : 'none'}, day ${offset}${grace}`,
          plan, period, trial, now: at(offset),
        });
      }
    }
  }
}

describe('SQL and TypeScript agree on which plan applies', () => {
  it.each(CASES)('$name', async ({ plan, period, trial, now }) => {
    const id = await store(plan, period, trial);
    expect(await planInDatabase(id, now)).toBe(effectivePlan({ plan, periodEndsAt: period, trialEndsAt: trial }, now));
  });

  it('turns over at the same second: one millisecond before the grace is over, and the moment itself', async () => {
    const id = await store('pedagang', END, null);
    const edge = graceEndsAt(END);
    expect(await planInDatabase(id, new Date(edge.getTime() - 1))).toBe('pedagang');
    expect(await planInDatabase(id, edge)).toBe('pemula');
  });
});

describe('exactness', () => {
  it('does not depend on the time zone of the session: ten days is 240 hours even across a clock change', async () => {
    // 1 November 2026 is the end of daylight saving time in New York: a day interval would make these ten days 241 hours.
    const end = new Date('2026-10-30T12:00:00Z');
    const id = await store('pedagang', end, null);
    const edge = graceEndsAt(end);
    for (const zone of ['UTC', 'America/New_York', 'Asia/Jakarta', 'Europe/London']) {
      await t.owner.db.execute(sql.raw(`set time zone '${zone}'`));
      expect(await planInDatabase(id, new Date(edge.getTime() - 1)), zone).toBe('pedagang');
      expect(await planInDatabase(id, edge), zone).toBe('pemula');
    }
    await t.owner.db.execute(sql`reset time zone`);
  });

  it('a trial that ends exactly now no longer counts, in both', async () => {
    const now = at(30);
    const id = await store('pemula', null, now);
    expect(await planInDatabase(id, now)).toBe(effectivePlan({ plan: 'pemula', trialEndsAt: now }, now));
    expect(await planInDatabase(id, now)).toBe('pemula');
    expect(await planInDatabase(id, new Date(now.getTime() - 1))).toBe('pedagang');
  });
});

describe('what a buyer sees of it: only whether the store can take one more order', () => {
  const can = (storeId: string, now: Date) => withContext(t.app.db, {}, (tx) => storeCanTakeOrder(tx, storeId, now));
  const orders = (storeId: string, count: number, createdAt: Date) => t.owner.db.insert(s.orders).values(
    Array.from({ length: count }, () => ({
      storeId, buyerName: 'Rina', buyerPhone: '+6281200000996', source: 'web' as const, estimatedTotal: 1000,
      trackingTokenHash: randomUUID(), createdAt,
    })),
  );

  it('a paid store with its period over keeps taking orders in the grace, then meets the Pemula limit of 100', async () => {
    const now = at(20);
    const id = await store('pedagang', END, null);
    await t.owner.db.update(s.orders).set({ createdAt: new Date('2026-01-01T00:00:00Z') }).where(eq(s.orders.storeId, id));
    await orders(id, 100, now);
    expect(await can(id, at(5))).toBe(true);  // still Pedagang: no limit
    expect(await can(id, now)).toBe(false);   // lowered to Pemula: 100 this month is the limit
  });
});

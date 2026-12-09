/** W-07d stage 1: only a platform admin may change the plan of a store, and only the four subscription fields. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let storeId: string;
let ownerId: string;
let otherOwnerId: string;
let adminId: string;
let staffId: string;
let buyerId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  const a = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  const b = await createStoreWithData(t.owner.db, 'toko-b', market.id);
  storeId = a.storeId;
  ownerId = a.owner.id;
  otherOwnerId = b.owner.id;
  adminId = (await createUser(t.owner.db, 'Admin', true)).id;
  staffId = (await createUser(t.owner.db, 'Karyawan')).id;
  await t.owner.db.insert(s.memberships).values({ userId: staffId, storeId, role: 'karyawan' });
  buyerId = (await createUser(t.owner.db, 'Pembeli')).id;
});
afterAll(async () => t?.drop());

const as = (userId: string, work: (tx: Parameters<Parameters<typeof withContext>[2]>[0]) => Promise<unknown>) =>
  withContext(t.app.db, { userId }, work);
const row = async () => (await t.owner.db.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, storeId)))[0]!;
const causeOf = (promise: Promise<unknown>) =>
  promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const change = (userId: string, set: Partial<typeof s.subscriptions.$inferInsert>) =>
  as(userId, (tx) => tx.update(s.subscriptions).set(set).where(eq(s.subscriptions.storeId, storeId)).returning()) as Promise<unknown[]>;

describe('langganan: who may change it', () => {
  it('lets a platform admin change the plan, the cycle, the trial and the end of the period', async () => {
    const trial = new Date('2027-01-15T00:00:00Z');
    const end = new Date('2027-02-15T00:00:00Z');
    const updated = await change(adminId, { plan: 'pedagang', cycle: 'tahunan', trialEndsAt: trial, currentPeriodEndsAt: end });
    expect(updated).toHaveLength(1);
    const now = await row();
    expect(now).toMatchObject({ plan: 'pedagang', cycle: 'tahunan' });
    expect(now.trialEndsAt!.getTime()).toBe(trial.getTime());
    expect(now.currentPeriodEndsAt!.getTime()).toBe(end.getTime());
  });

  it('lets an admin clear the dates', async () => {
    await change(adminId, { trialEndsAt: null, currentPeriodEndsAt: null });
    expect(await row()).toMatchObject({ trialEndsAt: null, currentPeriodEndsAt: null });
  });

  it.each([['the owner of that store', () => ownerId], ['the owner of another store', () => otherOwnerId],
    ['an employee of that store', () => staffId], ['a buyer', () => buyerId]])('does not let %s change it, not even to a better plan', async (_, who) => {
    const before = await row();
    expect(await change(who(), { plan: 'juragan' })).toHaveLength(0); // row-level security: the row is not theirs to update
    expect(await row()).toEqual(before);
  });

  it('does not let a request without a signed-in user change it', async () => {
    const before = await row();
    const result = await withContext(t.app.db, {}, (tx) => tx.update(s.subscriptions).set({ plan: 'juragan' })
      .where(eq(s.subscriptions.storeId, storeId)).returning());
    expect(result).toHaveLength(0);
    expect(await row()).toEqual(before);
  });
});

describe('langganan: what the app role may touch', () => {
  it('cannot move a subscription to another store, make one, or delete one, even as an admin', async () => {
    const otherStore = (await t.owner.db.select().from(s.stores).where(eq(s.stores.slug, 'toko-b')))[0]!.id;
    expect(await causeOf(as(adminId, (tx) => tx.update(s.subscriptions).set({ storeId: otherStore }).where(eq(s.subscriptions.storeId, storeId)))))
      .toMatch(/permission denied/);
    expect(await causeOf(as(adminId, (tx) => tx.insert(s.subscriptions).values({ storeId: otherStore })))).toMatch(/permission denied|violates|row-level/);
    expect(await causeOf(as(adminId, (tx) => tx.delete(s.subscriptions).where(eq(s.subscriptions.storeId, storeId))))).toMatch(/permission denied/);
    expect(await row()).toBeDefined();
  });

  it('cannot rewrite the creation time of a subscription', async () => {
    expect(await causeOf(as(adminId, (tx) => tx.update(s.subscriptions).set({ createdAt: new Date(0) }).where(eq(s.subscriptions.storeId, storeId)))))
      .toMatch(/permission denied/);
  });

  it('an invoice is no longer read only, but only an admin writes one (migration 0014, see invoice-write.test.ts)', async () => {
    // Either refused outright or no row is visible to change: what matters is the state below.
    await causeOf(as(ownerId, (tx) => tx.execute(sql`update tagihan set status = 'lunas', dibayar_pada = now()`)));
    const [paid] = await t.owner.db.select().from(s.invoices).where(eq(s.invoices.storeId, storeId));
    expect(paid!.status).toBe('belum_dibayar');
  });
});

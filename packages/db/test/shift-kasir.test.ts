/** Migration 0067: cashier shifts (one open per store, a closed one never changes, isolation by store) and the expense channel. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};
const staff = (store: typeof A) => ({ userId: store.owner.id, storeId: store.storeId });
const shift = (store: typeof A, values: Partial<typeof s.cashierShifts.$inferInsert> = {}) =>
  t.owner.db.insert(s.cashierShifts).values({ storeId: store.storeId, cashierId: store.owner.id, ...values }).returning().then((r) => r[0]!);
const CLOSED = { status: 'tutup', closedBy: undefined, expectedCash: 100, countedCash: 100, difference: 0, nonCashSummary: { qris: 0, transfer: 0, bon: 0 } } as const;
const closeValues = (store: typeof A, over: Partial<typeof s.cashierShifts.$inferInsert> = {}) => ({ ...CLOSED, closedAt: new Date(Date.now() + 60_000), closedBy: store.owner.id, ...over });

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'shift-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'shift-b', market!.id);
});
afterAll(async () => t?.drop());

describe('one open shift per store', () => {
  it('refuses a second open shift in the same store, but not in another, and allows a new one after closing', async () => {
    const first = await shift(A);
    await rejects(shift(A), /shift_kasir_satu_buka/);
    await shift(B);
    await t.owner.db.update(s.cashierShifts).set(closeValues(A)).where(eq(s.cashierShifts.id, first.id));
    expect((await shift(A)).status).toBe('buka');
  });
});

describe('the shape of a shift', () => {
  it('keeps the figures of a closed shift complete and consistent, and a difference explained', async () => {
    const open = await t.owner.db.transaction(async (tx) => (await tx.insert(s.cashierShifts).values({ storeId: B.storeId, cashierId: B.owner.id }).onConflictDoNothing().returning())[0]);
    const target = open ?? (await t.owner.db.select().from(s.cashierShifts).where(eq(s.cashierShifts.storeId, B.storeId)))[0]!;
    const update = (values: Partial<typeof s.cashierShifts.$inferInsert>) => t.owner.db.update(s.cashierShifts).set(values).where(eq(s.cashierShifts.id, target.id));
    await rejects(update({ status: 'tutup' }), /shift_tutup_lengkap/);
    await rejects(update(closeValues(B, { difference: 5, note: 'x' })), /shift_tutup_lengkap/);
    await rejects(update(closeValues(B, { countedCash: 90, difference: -10 })), /shift_selisih_dijelaskan/);
    await rejects(update(closeValues(B, { countedCash: -1, difference: -101 })), /shift_fisik_wajar/);
    await update(closeValues(B, { countedCash: 90, difference: -10, note: 'Kembalian salah' }));
    expect((await t.owner.db.select().from(s.cashierShifts).where(eq(s.cashierShifts.id, target.id)))[0]).toMatchObject({ status: 'tutup', difference: -10 });
  });

  it('refuses a negative float and an invalid status', async () => {
    await rejects(shift(B, { openingFloat: -1 }), /shift_modal_wajar/);
    await rejects(shift(B, { status: 'macet' as never }), /shift_status/);
  });
});

describe('a shift is a record', () => {
  it('can no longer be changed once closed, never deleted, and never loses who or when it was opened', async () => {
    const [market] = await t.owner.db.select().from(s.markets);
    const C = await createStoreWithData(t.owner.db, 'shift-c', market!.id);
    const open = await shift(C, { openingFloat: 50 });
    await rejects(t.owner.db.update(s.cashierShifts).set({ openingFloat: 5 }).where(eq(s.cashierShifts.id, open.id)), /tidak boleh diubah/);
    await rejects(t.owner.db.update(s.cashierShifts).set({ cashierId: A.owner.id }).where(eq(s.cashierShifts.id, open.id)), /tidak boleh diubah/);
    await t.owner.db.update(s.cashierShifts).set(closeValues(C)).where(eq(s.cashierShifts.id, open.id));
    await rejects(t.owner.db.update(s.cashierShifts).set({ note: 'ubah' }).where(eq(s.cashierShifts.id, open.id)), /sudah ditutup/);
    await rejects(t.owner.db.delete(s.cashierShifts).where(eq(s.cashierShifts.id, open.id)), /tidak boleh dihapus/);
  });
});

describe('row-level security', () => {
  it('shows a store only its own shifts and refuses to write into another store or in another person\'s name', async () => {
    const [market] = await t.owner.db.select().from(s.markets);
    const D = await createStoreWithData(t.owner.db, 'shift-d', market!.id);
    const E = await createStoreWithData(t.owner.db, 'shift-e', market!.id);
    const mine = await shift(D);
    expect(await withContext(t.app.db, staff(D), (tx) => tx.select().from(s.cashierShifts).where(eq(s.cashierShifts.id, mine.id)))).toHaveLength(1);
    expect(await withContext(t.app.db, staff(E), (tx) => tx.select().from(s.cashierShifts).where(eq(s.cashierShifts.id, mine.id)))).toHaveLength(0);
    await rejects(withContext(t.app.db, staff(E), (tx) => tx.insert(s.cashierShifts).values({ storeId: D.storeId, cashierId: E.owner.id })), /row-level security/);
    await rejects(withContext(t.app.db, staff(E), (tx) => tx.insert(s.cashierShifts).values({ storeId: E.storeId, cashierId: D.owner.id })), /row-level security/);
    expect(await withContext(t.app.db, staff(E), (tx) => tx.update(s.cashierShifts).set({ note: 'x' }).where(eq(s.cashierShifts.id, mine.id)).returning())).toHaveLength(0);
    await rejects(withContext(t.app.db, staff(D), (tx) => tx.delete(s.cashierShifts).where(eq(s.cashierShifts.id, mine.id))), /permission denied/);
    await rejects(withContext(t.app.db, staff(D), (tx) => tx.update(s.cashierShifts).set({ openingFloat: 1 }).where(eq(s.cashierShifts.id, mine.id))), /permission denied/);
  });
});

describe('the channel of an expense', () => {
  it('is cash unless said otherwise, and only cash or non-cash', async () => {
    const make = (values: Partial<typeof s.expenses.$inferInsert> = {}) => t.owner.db.insert(s.expenses).values({
      storeId: A.storeId, category: 'transport', amount: 1_000, date: '2026-12-25', recordedBy: A.owner.id, ...values,
    }).returning().then((r) => r[0]!);
    expect((await make()).channel).toBe('tunai');
    expect((await make({ channel: 'non_tunai' })).channel).toBe('non_tunai');
    await rejects(make({ channel: 'kartu' as never }), /pengeluaran_kanal/);
  });
});

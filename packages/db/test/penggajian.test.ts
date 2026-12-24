/** Migration 0063: pay rules, advances, payslips and their lines: isolation, what a worker may read, and the guards. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;
let staffUserId: string;
let otherStaffId: string;
let mine: { id: string };
let colleague: { id: string };
let theirs: { id: string };

const owner = (store: typeof A) => ({ userId: store.owner.id, storeId: store.storeId });
const staff = (userId: string) => ({ userId, storeId: A.storeId });
const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};
const worker = (storeId: string, values: Partial<typeof s.workers.$inferInsert> = {}) =>
  t.owner.db.insert(s.workers).values({ storeId, name: 'Pekerja Uji', task: 'helper', workDays: [1, 2, 3, 4, 5, 6], ...values }).returning().then((r) => r[0]!);
const slipValues = (storeId: string, workerId: string, ownerId: string, values: Partial<typeof s.payslips.$inferInsert> = {}): typeof s.payslips.$inferInsert => ({
  storeId, workerId, periodStart: '2026-12-01', periodEnd: '2026-12-31', kind: 'bulanan', base: 3_000_000, absenceDeduction: 0, additions: 0, manualDeductions: 0,
  advanceDeduction: 0, total: 3_000_000, daysPresent: 26, daysLeave: 0, daysSick: 0, daysAbsent: 0, daysScheduled: 26, daysUnpaid: 0, status: 'dibayar', idempotencyKey: `k-${Math.random()}`,
  paidBy: ownerId, paidAt: new Date(), ...values,
});
const slip = (storeId: string, workerId: string, ownerId: string, values: Partial<typeof s.payslips.$inferInsert> = {}) =>
  t.owner.db.insert(s.payslips).values(slipValues(storeId, workerId, ownerId, values)).returning().then((r) => r[0]!);

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'gaji-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'gaji-b', market!.id);
  staffUserId = (await createUser(t.owner.db, 'Karyawan Satu')).id;
  otherStaffId = (await createUser(t.owner.db, 'Karyawan Dua')).id;
  await t.owner.db.insert(s.memberships).values([
    { userId: staffUserId, storeId: A.storeId, role: 'karyawan' }, { userId: otherStaffId, storeId: A.storeId, role: 'karyawan' },
  ]);
  mine = await worker(A.storeId, { name: 'Sri Berakun', userId: staffUserId });
  colleague = await worker(A.storeId, { name: 'Dwi Berakun', userId: otherStaffId });
  theirs = await worker(B.storeId, { name: 'Pekerja Toko B' });
});
afterAll(async () => t?.drop());

describe('isolation between stalls', () => {
  it('lets an owner see the rules, advances and slips of their own stall only', async () => {
    await t.owner.db.insert(s.payRules).values([
      { storeId: A.storeId, workerId: mine.id, effectiveFrom: '2026-01-01', kind: 'bulanan', amount: 3_000_000, createdBy: A.owner.id },
      { storeId: B.storeId, workerId: theirs.id, effectiveFrom: '2026-01-01', kind: 'harian', amount: 80_000, createdBy: B.owner.id },
    ]);
    await t.owner.db.insert(s.advances).values([
      { storeId: A.storeId, workerId: mine.id, amount: 100_000, balance: 100_000, date: '2026-12-02', createdBy: A.owner.id },
      { storeId: B.storeId, workerId: theirs.id, amount: 50_000, balance: 50_000, date: '2026-12-02', createdBy: B.owner.id },
    ]);
    await slip(A.storeId, mine.id, A.owner.id);
    await slip(B.storeId, theirs.id, B.owner.id);
    const seen = await withContext(t.app.db, owner(A), async (tx) => ({
      rules: await tx.select().from(s.payRules), advances: await tx.select().from(s.advances), slips: await tx.select().from(s.payslips),
    }));
    expect(seen.rules.map((r) => r.workerId)).toEqual([mine.id]);
    expect(seen.advances.map((a) => a.workerId)).toEqual([mine.id]);
    expect(seen.slips.map((p) => p.workerId)).toEqual([mine.id]);
  });

  it('refuses an owner a row that points at a worker of another stall', async () => {
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.insert(s.payRules).values({ storeId: A.storeId, workerId: theirs.id, effectiveFrom: '2026-02-01', kind: 'harian', amount: 1, createdBy: A.owner.id })), /foreign key|row-level security/);
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.insert(s.advances).values({ storeId: B.storeId, workerId: theirs.id, amount: 1, balance: 1, date: '2026-12-02', createdBy: A.owner.id })), /row-level security|violates/);
  });
});

describe('what a worker with an account may read', () => {
  let paid: { id: string };
  beforeAll(async () => {
    paid = await slip(A.storeId, mine.id, A.owner.id, { periodStart: '2026-11-01', periodEnd: '2026-11-30' });
    await slip(A.storeId, mine.id, A.owner.id, { periodStart: '2026-10-01', periodEnd: '2026-10-31', status: 'dibatalkan', cancelledBy: A.owner.id, cancelledAt: new Date() });
    await slip(A.storeId, colleague.id, A.owner.id, { periodStart: '2026-11-01', periodEnd: '2026-11-30' });
    await t.owner.db.insert(s.payslipLines).values([
      { storeId: A.storeId, payslipId: paid.id, kind: 'gaji_pokok', label: 'Gaji pokok', amount: 3_000_000 },
    ]);
  });

  it('sees only their own paid slips and their lines', async () => {
    const seen = await withContext(t.app.db, staff(staffUserId), async (tx) => ({ slips: await tx.select().from(s.payslips), lines: await tx.select().from(s.payslipLines) }));
    expect(seen.slips.every((p) => p.workerId === mine.id && p.status === 'dibayar')).toBe(true);
    expect(seen.slips.map((p) => p.periodStart).sort()).toEqual(['2026-11-01', '2026-12-01']);
    expect(seen.lines).toHaveLength(1);
    const colleagueSees = await withContext(t.app.db, staff(otherStaffId), (tx) => tx.select().from(s.payslipLines));
    expect(colleagueSees).toHaveLength(0);
  });

  it('cannot read or write rules and advances, or write a slip', async () => {
    const seen = await withContext(t.app.db, staff(staffUserId), async (tx) => ({ rules: await tx.select().from(s.payRules), advances: await tx.select().from(s.advances) }));
    expect(seen.rules).toHaveLength(0);
    expect(seen.advances).toHaveLength(0);
    await rejects(withContext(t.app.db, staff(staffUserId), (tx) => tx.insert(s.payslips).values(slipValues(A.storeId, mine.id, staffUserId, { periodStart: '2026-09-01', periodEnd: '2026-09-30' }))), /row-level security/);
  });
});

describe('the guards', () => {
  it('has no way to delete a rule, an advance, a slip or a line', async () => {
    for (const table of [s.payRules, s.advances, s.payslips, s.payslipLines]) {
      await rejects(withContext(t.app.db, owner(A), (tx) => tx.delete(table)), /permission denied/);
    }
  });

  it('allows a paid slip only to be cancelled, never to change its numbers', async () => {
    const target = await slip(A.storeId, mine.id, A.owner.id, { periodStart: '2026-08-01', periodEnd: '2026-08-31' });
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.update(s.payslips).set({ total: 1 }).where(eq(s.payslips.id, target.id))), /payslip cannot be changed/);
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.update(s.payslips).set({ periodEnd: '2026-09-30' }).where(eq(s.payslips.id, target.id))), /payslip cannot be changed/);
    const [done] = await withContext(t.app.db, owner(A), (tx) => tx.update(s.payslips).set({ status: 'dibatalkan', cancelledBy: A.owner.id, cancelledAt: new Date() }).where(eq(s.payslips.id, target.id)).returning());
    expect(done!.status).toBe('dibatalkan');
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.update(s.payslips).set({ status: 'dibayar' }).where(eq(s.payslips.id, target.id))), /payslip cannot be changed/);
  });

  it('allows one paid slip per worker and period start, but a cancelled one makes room', async () => {
    await rejects(slip(A.storeId, mine.id, A.owner.id, { periodStart: '2026-11-01', periodEnd: '2026-11-30' }), /slip_gaji_satu_dibayar/);
    await slip(A.storeId, mine.id, A.owner.id, { periodStart: '2026-10-01', periodEnd: '2026-10-31' });
  });

  it('keeps an advance balance between zero and the amount, and lets only the balance change', async () => {
    const [adv] = await t.owner.db.insert(s.advances).values({ storeId: A.storeId, workerId: colleague.id, amount: 100_000, balance: 100_000, date: '2026-12-03', createdBy: A.owner.id }).returning();
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.update(s.advances).set({ balance: -1 }).where(eq(s.advances.id, adv!.id))), /kasbon_sisa/);
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.update(s.advances).set({ balance: 100_001 }).where(eq(s.advances.id, adv!.id))), /kasbon_sisa/);
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.update(s.advances).set({ amount: 5 }).where(eq(s.advances.id, adv!.id))), /advance cannot be changed/);
    const [after] = await withContext(t.app.db, owner(A), (tx) => tx.update(s.advances).set({ balance: 40_000 }).where(eq(s.advances.id, adv!.id)).returning());
    expect(after!.balance).toBe(40_000);
  });

  it('keeps one rule per worker per start date and the right amounts for each kind', async () => {
    await rejects(t.owner.db.insert(s.payRules).values({ storeId: A.storeId, workerId: mine.id, effectiveFrom: '2026-01-01', kind: 'harian', amount: 1, createdBy: A.owner.id }), /aturan_gaji_satu_tanggal/);
    await rejects(t.owner.db.insert(s.payRules).values({ storeId: A.storeId, workerId: mine.id, effectiveFrom: '2026-03-01', kind: 'bagi_hasil', createdBy: A.owner.id }), /aturan_gaji_jenis/);
    await rejects(t.owner.db.insert(s.payRules).values({ storeId: A.storeId, workerId: mine.id, effectiveFrom: '2026-03-02', kind: 'bagi_hasil', percentBp: 10_001, createdBy: A.owner.id }), /aturan_gaji_jenis/);
    await rejects(t.owner.db.insert(s.payRules).values({ storeId: A.storeId, workerId: mine.id, effectiveFrom: '2026-03-03', kind: 'bulanan', amount: 0, createdBy: A.owner.id }), /aturan_gaji_jenis/);
    await t.owner.db.insert(s.payRules).values({ storeId: A.storeId, workerId: mine.id, effectiveFrom: '2026-03-04', kind: 'bagi_hasil', percentBp: 500, createdBy: A.owner.id });
  });

  it('knows the expense category gaji', async () => {
    const [expense] = await t.owner.db.insert(s.expenses).values({ storeId: A.storeId, category: 'gaji', amount: 1_000, date: '2026-12-24', recordedBy: A.owner.id }).returning();
    expect(expense!.category).toBe('gaji');
  });
});

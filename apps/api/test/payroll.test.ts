/** Team stage 2: pay rules, advances, payslips. Numbers come from `computePayslip`; here is what the routes add (periods, money, audit, access). */
import { scheduledDates } from '@bakulanku/shared';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
beforeEach(() => { h.clock.now = new Date('2026-12-07T05:00:00Z'); }); // Monday 12:00 in Jakarta
afterAll(() => h?.close());

async function main(plan: 'pemula' | 'pedagang' | 'juragan' = 'pedagang') {
  const store = await h.store(`gaji-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const worker = async (store: Store, body: object = {}) => (await h.request('POST', U(store, '/workers'), store.cookie, { name: `Pekerja ${++n}`, ...body })).json();
const rule = (store: Store, workerId: string, body: object, cookie = store.cookie) => h.request('PUT', U(store, `/workers/${workerId}/pay-rule`), cookie, body);
const key = () => `kunci-${++n}-abcdefgh`;
const NOV = { from: '2026-11-01', to: '2026-11-30' }; // 30 days, five Sundays: 25 scheduled days Monday to Saturday
const preview = (store: Store, workerId: string, body: object = {}, cookie = store.cookie) =>
  h.request('POST', U(store, '/payslips/preview'), cookie, { workerId, ...NOV, ...body });
const pay = (store: Store, workerId: string, body: object = {}, idem = key(), cookie = store.cookie) =>
  h.request('POST', U(store, '/payslips'), cookie, { workerId, ...NOV, ...body }, { 'idempotency-key': idem });
const advance = (store: Store, workerId: string, amount: number, idem = key(), cookie = store.cookie) =>
  h.request('POST', U(store, `/workers/${workerId}/advances`), cookie, { amount }, { 'idempotency-key': idem });
const codeOf = (res: { statusCode: number; json: () => { error?: { code: string } } }) => [res.statusCode, res.json().error?.code];

/** Every scheduled day of the period present, then the given overrides. */
async function attend(store: Store, workerId: string, from: string, to: string, overrides: Record<string, 'hadir' | 'izin' | 'sakit' | 'alpa' | 'libur'> = {}, workDays = [1, 2, 3, 4, 5, 6]) {
  const rows = scheduledDates(workDays, from, to).map((date) => ({
    storeId: store.storeId, workerId, date, status: overrides[date] ?? 'hadir', recordedBy: store.owner.id, source: 'pemilik' as const,
  }));
  await db().insert(h.s.attendance).values(rows);
}
const novDays = (store: Store, workerId: string, overrides: Parameters<typeof attend>[4] = {}) => attend(store, workerId, NOV.from, NOV.to, overrides);
const gajiExpenses = (store: Store) => db().select().from(h.s.expenses).where(and(eq(h.s.expenses.storeId, store.storeId), eq(h.s.expenses.category, 'gaji')));
const counts = async (store: Store) => {
  const expenses = await gajiExpenses(store);
  const cash = await db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.storeId, store.storeId));
  return {
    slips: (await db().select().from(h.s.payslips).where(eq(h.s.payslips.storeId, store.storeId))).length,
    expenses: expenses.length,
    cash: cash.filter((entry) => expenses.some((e) => e.id === entry.expenseId)).length,
  };
};
const monthly = (store: Store, workerId: string, extra: object = {}) => rule(store, workerId, { kind: 'bulanan', amount: 3_000_000, effectiveFrom: '2026-01-01', ...extra });

describe('the pay rule', () => {
  it('keeps a history: the rule in force is the latest one that started on or before today', async () => {
    const A = await main();
    const w = await worker(A);
    expect(codeOf(await h.request('GET', U(A, `/workers/${w.id}/pay-rule`), A.cookie))).toEqual([200, undefined]);
    expect((await h.request('GET', U(A, `/workers/${w.id}/pay-rule`), A.cookie)).json()).toEqual({ current: null, history: [] });
    await monthly(A, w.id);
    const second = await rule(A, w.id, { kind: 'harian', amount: 90_000, effectiveFrom: '2026-12-01' });
    expect(second.statusCode, second.body).toBe(200);
    const state = second.json();
    expect(state.current).toMatchObject({ kind: 'harian', amount: 90_000, effectiveFrom: '2026-12-01' });
    expect(state.history).toHaveLength(2);
    const audit = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, A.storeId), eq(h.s.auditLogs.action, 'gaji.aturan')));
    expect(audit).toHaveLength(2);
  });

  it('refuses an employee, a worker of another stall, and a plan without the feature', async () => {
    const A = await main();
    const B = await main();
    const w = await worker(A);
    const foreign = await worker(B);
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await monthly(A, w.id, {}).then((r) => r.statusCode))).toBe(200);
    expect((await rule(A, w.id, { kind: 'harian', amount: 1_000 }, staff.cookie)).statusCode).toBe(403);
    expect(codeOf(await monthly(A, foreign.id))).toEqual([404, 'pekerja_tidak_ada']);
    await db().update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect(codeOf(await monthly(A, w.id, { effectiveFrom: '2026-02-01' }))).toEqual([403, 'fitur_paket']);
    expect((await h.request('GET', U(A, `/workers/${w.id}/pay-rule`), A.cookie)).statusCode).toBe(200);
  });
});

describe('the preview', () => {
  it('computes a monthly slip from the attendance and writes nothing', async () => {
    const A = await main();
    const w = await worker(A);
    await monthly(A, w.id);
    await novDays(A, w.id, { '2026-11-03': 'alpa', '2026-11-04': 'alpa', '2026-11-05': 'izin', '2026-11-06': 'sakit' });
    const before = await counts(A);
    const res = await preview(A, w.id, { lines: [{ kind: 'bonus', label: 'Ramai', amount: 100_000 }] });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      id: null, status: null, kind: 'bulanan', base: 3_000_000, absenceDeduction: 3 * 120_000, additions: 100_000, total: 3_000_000 - 360_000 + 100_000,
      counts: { alpa: 2, izin: 1, sakit: 1, scheduled: 25, unrecorded: 0 },
    });
    expect(await counts(A)).toEqual(before);
  });

  it('warns about scheduled days nobody recorded and does not deduct them', async () => {
    const A = await main();
    const w = await worker(A);
    await monthly(A, w.id);
    await attend(A, w.id, '2026-11-03', '2026-11-30');
    const res = (await preview(A, w.id)).json();
    expect(res.counts.unrecorded).toBe(1);
    expect(res.warnings).toContain('1 hari belum dicatat');
    expect(res.absenceDeduction).toBe(0);
  });

  it('takes the profit share from the money in of the period, net of what was cancelled', async () => {
    const A = await main();
    const w = await worker(A);
    await rule(A, w.id, { kind: 'bagi_hasil', percentBp: 500, effectiveFrom: '2026-01-01' });
    await db().insert(h.s.cashEntries).values([
      { storeId: A.storeId, direction: 'masuk', amount: 10_000_000, source: 'kasir', channel: 'tunai', description: 'Penjualan', date: '2026-11-10' },
      { storeId: A.storeId, direction: 'masuk', amount: 5_000_000, source: 'kasir', channel: 'tunai', description: 'Di luar periode', date: '2026-12-01' },
    ]);
    const res = (await preview(A, w.id)).json();
    expect(res).toMatchObject({ kind: 'bagi_hasil', base: 500_000, total: 500_000 });
  });

  it('refuses a period that has not ended, a reversed range, and a worker without a rule', async () => {
    const A = await main();
    const w = await worker(A);
    expect(codeOf(await preview(A, w.id))).toEqual([409, 'aturan_belum_ada']);
    await monthly(A, w.id);
    expect(codeOf(await preview(A, w.id, { from: '2026-12-01', to: '2026-12-31' }))).toEqual([400, 'periode_belum_selesai']);
    expect(codeOf(await preview(A, w.id, { from: '2026-11-30', to: '2026-11-01' }))).toEqual([400, 'rentang_tanggal']);
  });

  it('lets a daily slip run up to today', async () => {
    const A = await main();
    const w = await worker(A);
    await rule(A, w.id, { kind: 'harian', amount: 80_000, effectiveFrom: '2026-01-01' });
    await attend(A, w.id, '2026-12-01', '2026-12-07');
    const res = await preview(A, w.id, { from: '2026-12-01', to: '2026-12-07' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().total).toBe(80_000 * 6);
    expect(codeOf(await preview(A, w.id, { from: '2026-12-01', to: '2026-12-08' }))).toEqual([400, 'periode_belum_selesai']);
  });
});

describe('paying a slip', () => {
  it('writes the slip, one gaji expense and one cash entry in one go, and freezes the numbers', async () => {
    const A = await main();
    const w = await worker(A);
    await monthly(A, w.id);
    await novDays(A, w.id, { '2026-11-03': 'alpa', '2026-11-04': 'alpa', '2026-11-05': 'izin' });
    const res = await pay(A, w.id, { lines: [{ kind: 'lembur', label: 'Malam', amount: 50_000 }] });
    expect(res.statusCode, res.body).toBe(201);
    const slip = res.json();
    expect(slip).toMatchObject({ status: 'dibayar', total: 3_000_000 - 360_000 + 50_000, kind: 'bulanan', name: w.name });
    expect(slip.id).toBeTruthy();
    const [expense] = await gajiExpenses(A);
    expect(expense).toMatchObject({ category: 'gaji', amount: slip.total });
    const cash = await db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.expenseId, expense!.id));
    expect(cash).toHaveLength(1);
    expect(cash[0]).toMatchObject({ direction: 'keluar', amount: slip.total, source: 'pengeluaran' });
    const lines = await db().select().from(h.s.payslipLines).where(eq(h.s.payslipLines.payslipId, slip.id));
    expect(lines.map((l) => l.kind).sort()).toEqual(['gaji_pokok', 'lembur', 'potongan_absen']);
    // Later changes to attendance do not touch the slip.
    expect((await h.request('PUT', U(A, `/workers/${w.id}/attendance/2026-11-03`), A.cookie, { status: 'hadir' })).statusCode).toBe(200);
    const listed = (await h.request('GET', U(A, `/payslips?workerId=${w.id}`), A.cookie)).json().items;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: slip.id, total: slip.total, absenceDeduction: 360_000 });
    const audit = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, A.storeId), eq(h.s.auditLogs.action, 'slip.bayar')));
    expect(audit).toHaveLength(1);
  });

  it('is idempotent: the same key answers the same slip, and a second slip for the same period is refused', async () => {
    const A = await main();
    const w = await worker(A);
    await monthly(A, w.id);
    await novDays(A, w.id);
    const idem = key();
    const first = await pay(A, w.id, {}, idem);
    const replay = await pay(A, w.id, {}, idem);
    expect(first.statusCode).toBe(201);
    expect(replay.statusCode).toBe(201);
    expect(replay.json().id).toBe(first.json().id);
    expect(codeOf(await pay(A, w.id))).toEqual([409, 'sudah_dibayar']);
    expect(codeOf(await pay(A, w.id, { from: '2026-11-15', to: '2026-11-30' }))).toEqual([409, 'periode_beririsan']);
    expect(await counts(A)).toEqual({ slips: 1, expenses: 1, cash: 1 });
  });

  it('survives two payments at the same moment: one slip, one expense', async () => {
    const A = await main();
    const w = await worker(A);
    await monthly(A, w.id);
    await novDays(A, w.id);
    const results = await Promise.all([pay(A, w.id), pay(A, w.id)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(await counts(A)).toEqual({ slips: 1, expenses: 1, cash: 1 });
  });

  it('writes no expense or cash when everything is taken by the advance, but still closes the slip', async () => {
    const A = await main();
    const w = await worker(A);
    await rule(A, w.id, { kind: 'harian', amount: 100_000, effectiveFrom: '2026-01-01' });
    await attend(A, w.id, '2026-12-01', '2026-12-02');
    await advance(A, w.id, 500_000);
    const before = await counts(A);
    const res = await pay(A, w.id, { from: '2026-12-01', to: '2026-12-02', advanceDeduction: 500_000 });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ total: 0, advanceDeduction: 200_000 });
    expect(await counts(A)).toEqual({ ...before, slips: before.slips + 1 });
  });

  it('refuses an employee, and after the plan falls back refuses paying while reading stays', async () => {
    const A = await main();
    const w = await worker(A);
    await monthly(A, w.id);
    await novDays(A, w.id);
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await pay(A, w.id, {}, key(), staff.cookie)).statusCode).toBe(403);
    expect((await pay(A, w.id)).statusCode).toBe(201);
    await db().update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect(codeOf(await pay(A, w.id, { from: '2026-10-01', to: '2026-10-31' }))).toEqual([403, 'fitur_paket']);
    expect((await h.request('GET', U(A, '/payslips'), A.cookie)).json().items).toHaveLength(1);
  });

  it('does not let another stall see or pay a slip of this one', async () => {
    const A = await main();
    const B = await main();
    const w = await worker(A);
    await monthly(A, w.id);
    await novDays(A, w.id);
    const slip = (await pay(A, w.id)).json();
    expect((await h.request('GET', U(B, '/payslips'), B.cookie)).json().items).toEqual([]);
    expect(codeOf(await h.request('POST', U(B, `/payslips/${slip.id}/cancel`), B.cookie, { reason: 'Coba' }))).toEqual([404, 'slip_tidak_ada']);
    expect(codeOf(await pay(B, w.id))).toEqual([404, 'pekerja_tidak_ada']);
  });
});

describe('advances', () => {
  it('records the money out at once as a gaji expense, and a slip takes instalments without moving money', async () => {
    const A = await main();
    const w = await worker(A);
    await rule(A, w.id, { kind: 'harian', amount: 100_000, effectiveFrom: '2026-01-01' });
    await attend(A, w.id, '2026-12-01', '2026-12-04');
    const given = await advance(A, w.id, 300_000);
    expect(given.statusCode, given.body).toBe(201);
    expect(given.json()).toMatchObject({ amount: 300_000, balance: 300_000 });
    const [expense] = await gajiExpenses(A);
    expect(expense).toMatchObject({ category: 'gaji', amount: 300_000 });
    expect((await h.request('GET', U(A, `/workers/${w.id}/advances`), A.cookie)).json()).toMatchObject({ totalBalance: 300_000 });
    const res = await pay(A, w.id, { from: '2026-12-01', to: '2026-12-04', advanceDeduction: 100_000 });
    expect(res.json()).toMatchObject({ total: 300_000, advanceDeduction: 100_000 });
    const expenses = await gajiExpenses(A);
    expect(expenses.map((e) => e.amount).sort((a, b) => a - b)).toEqual([300_000, 300_000]);
    expect((await h.request('GET', U(A, `/workers/${w.id}/advances`), A.cookie)).json()).toMatchObject({ totalBalance: 200_000 });
  });

  it('refuses an instalment above the balance, and replays the same key as the same advance', async () => {
    const A = await main();
    const w = await worker(A);
    await rule(A, w.id, { kind: 'harian', amount: 100_000, effectiveFrom: '2026-01-01' });
    await attend(A, w.id, '2026-12-01', '2026-12-04');
    const idem = key();
    const first = await advance(A, w.id, 100_000, idem);
    const replay = await advance(A, w.id, 100_000, idem);
    expect(replay.json().id).toBe(first.json().id);
    expect((await db().select().from(h.s.advances).where(eq(h.s.advances.storeId, A.storeId)))).toHaveLength(1);
    expect(codeOf(await pay(A, w.id, { from: '2026-12-01', to: '2026-12-04', advanceDeduction: 100_001 }))).toEqual([409, 'kasbon_melebihi_sisa']);
  });

  it('is refused to an employee and to a worker who stopped', async () => {
    const A = await main();
    const w = await worker(A);
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await advance(A, w.id, 10_000, key(), staff.cookie)).statusCode).toBe(403);
    await h.request('PATCH', U(A, `/workers/${w.id}`), A.cookie, { active: false });
    expect(codeOf(await advance(A, w.id, 10_000))).toEqual([409, 'pekerja_nonaktif']);
  });
});

describe('cancelling a slip', () => {
  async function paidWithAdvance() {
    const A = await main();
    const w = await worker(A);
    await rule(A, w.id, { kind: 'harian', amount: 100_000, effectiveFrom: '2026-01-01' });
    await attend(A, w.id, '2026-12-01', '2026-12-04');
    await advance(A, w.id, 350_000);
    const slip = (await pay(A, w.id, { from: '2026-12-01', to: '2026-12-04', advanceDeduction: 100_000 })).json();
    return { A, w, slip };
  }
  const cancel = (store: Store, id: string, cookie = store.cookie) => h.request('POST', U(store, `/payslips/${id}/cancel`), cookie, { reason: 'Salah hitung' });

  it('reverses the cash, brings the advance back, marks the slip cancelled and audits it', async () => {
    const { A, w, slip } = await paidWithAdvance();
    const res = await cancel(A, slip.id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ id: slip.id, status: 'dibatalkan' });
    const [row] = (await gajiExpenses(A)).filter((e) => e.amount === slip.total);
    expect(row!.voidedAt).not.toBeNull();
    const reversing = await db().select().from(h.s.cashEntries).where(and(eq(h.s.cashEntries.expenseId, row!.id), eq(h.s.cashEntries.direction, 'masuk')));
    expect(reversing).toHaveLength(1);
    expect((await h.request('GET', U(A, `/workers/${w.id}/advances`), A.cookie)).json()).toMatchObject({ totalBalance: 350_000 });
    expect(codeOf(await cancel(A, slip.id))).toEqual([409, 'sudah_dibatalkan']);
    const audit = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, A.storeId), eq(h.s.auditLogs.action, 'slip.batal')));
    expect(audit.map((a) => a.result).sort()).toEqual(['berhasil', 'ditolak']);
    // The period is free again.
    expect((await pay(A, w.id, { from: '2026-12-01', to: '2026-12-04' })).statusCode).toBe(201);
  });

  it('is the owner alone, and an employee is refused', async () => {
    const { A, slip } = await paidWithAdvance();
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await cancel(A, slip.id, staff.cookie)).statusCode).toBe(403);
  });

  it('keeps the expense of a slip from being voided on its own', async () => {
    const { A, slip } = await paidWithAdvance();
    const [row] = (await gajiExpenses(A)).filter((e) => e.amount === slip.total);
    const res = await h.request('POST', U(A, `/expenses/${row!.id}/void`), A.cookie, { reason: 'Coba' });
    expect(codeOf(res)).toEqual([409, 'pengeluaran_gaji']);
  });
});

describe('what a worker with an account reads', () => {
  it('sees their own paid slips only, and a stranger is told they are not a worker', async () => {
    const A = await main();
    const staff = await h.member(A.storeId, 'karyawan');
    const other = await h.member(A.storeId, 'karyawan');
    const mine = await worker(A, { name: 'Sri', userId: staff.user.id });
    const theirs = await worker(A, { name: 'Dwi', userId: other.user.id });
    for (const w of [mine, theirs]) { await monthly(A, w.id); await novDays(A, w.id); await pay(A, w.id); }
    const seen = (await h.request('GET', U(A, '/payslips/me'), staff.cookie)).json().items;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ workerId: mine.id, status: 'dibayar' });
    const stranger = await h.member(A.storeId, 'karyawan');
    expect(codeOf(await h.request('GET', U(A, '/payslips/me'), stranger.cookie))).toEqual([404, 'bukan_pekerja']);
    expect((await h.request('GET', U(A, '/payslips'), staff.cookie)).statusCode).toBe(403);
  });
});

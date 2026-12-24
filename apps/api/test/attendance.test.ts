/** Team stage 1: attendance. The owner writes any day; a worker with an account writes their own Masuk and Pulang, on the stall's own day. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const W = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}/workers${tail}`;
const AT = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}/attendance${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
beforeEach(() => { h.clock.now = new Date('2026-12-07T05:00:00Z'); }); // 12:00 in Jakarta
afterAll(() => h?.close());

async function main(plan: 'pemula' | 'pedagang' | 'juragan' = 'pedagang') {
  const store = await h.store(`absen-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const worker = async (store: Store, body: object = {}) => (await h.request('POST', W(store), store.cookie, { name: `Pekerja ${++n}`, ...body })).json();
/** An employee account linked to a worker. */
async function withAccount(store: Store) {
  const staff = await h.member(store.storeId, 'karyawan');
  const w = await worker(store, { name: 'Sri Berakun', userId: staff.user.id });
  return { ...staff, worker: w };
}
const put = (store: Store, workerId: string, date: string, body: object, cookie = store.cookie) =>
  h.request('PUT', W(store, `/${workerId}/attendance/${date}`), cookie, body);
const clockIn = (store: Store, cookie: string) => h.request('POST', AT(store, '/me/clock-in'), cookie);
const clockOut = (store: Store, cookie: string) => h.request('POST', AT(store, '/me/clock-out'), cookie);
const rows = (workerId: string) => db().select().from(h.s.attendance).where(eq(h.s.attendance.workerId, workerId));
const codeOf = (res: { statusCode: number; json: () => { error?: { code: string } } }) => [res.statusCode, res.json().error?.code];

describe('the owner writes a day', () => {
  it('writes a present day with times, then corrects it, and audits the old and the new', async () => {
    const A = await main();
    const w = await worker(A);
    const first = await put(A, w.id, '2026-12-05', { status: 'hadir', clockIn: '2026-12-05T00:30:00Z', clockOut: '2026-12-05T09:00:00Z', note: 'Datang pagi' });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ date: '2026-12-05', status: 'hadir', source: 'pemilik', note: 'Datang pagi' });
    const second = await put(A, w.id, '2026-12-05', { status: 'sakit' });
    expect(second.json()).toMatchObject({ status: 'sakit', clockIn: null, clockOut: null });
    expect(await rows(w.id)).toHaveLength(1);
    const entries = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, A.storeId), eq(h.s.auditLogs.action, 'absensi.catat'), eq(h.s.auditLogs.result, 'berhasil')));
    expect(entries).toHaveLength(2);
    const detail = entries.map((e) => e.detail as { from: { status: string } | null; to: { status: string } });
    expect(detail.find((d) => d.from === null)!.to.status).toBe('hadir');
    expect(detail.find((d) => d.from !== null)!).toMatchObject({ from: { status: 'hadir' }, to: { status: 'sakit' } });
  });

  it('refuses tomorrow, a departure before the arrival, a worker who stopped, and a worker of another stall, saving nothing', async () => {
    const A = await main();
    const B = await main();
    const w = await worker(A);
    const stopped = await worker(A, { name: 'Sudah Berhenti' });
    await h.request('PATCH', W(A, `/${stopped.id}`), A.cookie, { active: false });
    const foreign = await worker(B);
    expect(codeOf(await put(A, w.id, '2026-12-08', { status: 'hadir' }))).toEqual([400, 'tanggal_depan']);
    expect(codeOf(await put(A, w.id, '2026-12-06', { status: 'hadir', clockIn: '2026-12-06T09:00:00Z', clockOut: '2026-12-06T08:00:00Z' }))).toEqual([400, 'jam_tidak_masuk_akal']);
    expect(codeOf(await put(A, stopped.id, '2026-12-06', { status: 'hadir' }))).toEqual([409, 'pekerja_nonaktif']);
    expect(codeOf(await put(A, foreign.id, '2026-12-06', { status: 'hadir' }))).toEqual([404, 'pekerja_tidak_ada']);
    expect(codeOf(await put(A, w.id, '2026-12-06', { status: 'cuti' }))).toEqual([400, expect.anything()]);
    expect(await rows(w.id)).toEqual([]);
    expect(await rows(stopped.id)).toEqual([]);
  });

  it('is refused to an employee, and writing stops after the plan falls back while reading stays', async () => {
    const A = await main();
    const w = await worker(A);
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await put(A, w.id, '2026-12-05', { status: 'hadir' }, staff.cookie)).statusCode).toBe(403);
    expect((await put(A, w.id, '2026-12-05', { status: 'hadir' })).statusCode).toBe(200);
    await db().update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect(codeOf(await put(A, w.id, '2026-12-04', { status: 'hadir' }))).toEqual([403, 'fitur_paket']);
    const month = await h.request('GET', AT(A, '?month=2026-12'), A.cookie);
    expect(month.statusCode).toBe(200);
    expect(month.json().workers[0].counts.hadir).toBe(1);
  });
});

describe('the month of the team', () => {
  it('counts every status per worker, lists the days in order, includes a worker who stopped, and shows zeros for a quiet month', async () => {
    const A = await main();
    const w = await worker(A, { name: 'Dina' });
    const gone = await worker(A, { name: 'Eko Berhenti' });
    for (const [date, status] of [['2026-12-01', 'hadir'], ['2026-12-02', 'hadir'], ['2026-12-03', 'izin'], ['2026-12-04', 'sakit'], ['2026-12-05', 'alpa'], ['2026-12-06', 'libur']] as const) {
      await put(A, w.id, date, { status });
    }
    await put(A, gone.id, '2026-12-01', { status: 'hadir' });
    await h.request('PATCH', W(A, `/${gone.id}`), A.cookie, { active: false });
    const december = (await h.request('GET', AT(A, '?month=2026-12'), A.cookie)).json();
    expect(december).toMatchObject({ month: '2026-12', today: '2026-12-07', timeZone: 'Asia/Jakarta' });
    const dina = december.workers.find((x: { name: string }) => x.name === 'Dina');
    expect(dina.counts).toEqual({ hadir: 2, izin: 1, sakit: 1, alpa: 1, libur: 1 });
    expect(dina.days.map((d: { date: string }) => d.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(december.workers.find((x: { name: string }) => x.name === 'Eko Berhenti')).toMatchObject({ active: false, counts: { hadir: 1 } });
    const quiet = (await h.request('GET', AT(A, '?month=2026-11'), A.cookie)).json();
    expect(quiet.workers.find((x: { name: string }) => x.name === 'Dina').counts).toEqual({ hadir: 0, izin: 0, sakit: 0, alpa: 0, libur: 0 });
    expect((await h.request('GET', AT(A, '?month=2026-13'), A.cookie)).statusCode).toBe(400);
  });

  it('shows another stall nothing of this team', async () => {
    const A = await main();
    const B = await main();
    const w = await worker(A, { name: 'Hanya Milik A' });
    await put(A, w.id, '2026-12-05', { status: 'hadir' });
    expect((await h.request('GET', AT(B, '?month=2026-12'), B.cookie)).json().workers).toEqual([]);
  });
});

describe('a worker with an account records their own day', () => {
  it('writes Masuk on the stall’s own day, even when it is another day in UTC, and then Pulang', async () => {
    const A = await main();
    const me = await withAccount(A);
    h.clock.now = new Date('2026-12-24T18:30:00Z'); // 25 December, 01:30 in Jakarta
    const arrival = await clockIn(A, me.cookie);
    expect(arrival.statusCode, arrival.body).toBe(201);
    expect(arrival.json()).toMatchObject({ date: '2026-12-25', status: 'hadir', source: 'mandiri', clockIn: '2026-12-24T18:30:00.000Z', clockOut: null });
    h.clock.now = new Date('2026-12-25T02:00:00Z');
    const leave = await clockOut(A, me.cookie);
    expect(leave.statusCode, leave.body).toBe(200);
    expect(leave.json()).toMatchObject({ date: '2026-12-25', clockOut: '2026-12-25T02:00:00.000Z' });
    expect(await rows(me.worker.id)).toHaveLength(1);
  });

  it('writes one Masuk only: the second, and two at the same moment, are answered 409 sudah_tercatat', async () => {
    const A = await main();
    const me = await withAccount(A);
    const both = await Promise.all([clockIn(A, me.cookie), clockIn(A, me.cookie)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.statusCode === 409)!.json().error.code).toBe('sudah_tercatat');
    expect(await rows(me.worker.id)).toHaveLength(1);
    expect(codeOf(await clockIn(A, me.cookie))).toEqual([409, 'sudah_tercatat']);
  });

  it('cannot leave before arriving, nor leave twice, and cannot arrive on a day the owner already wrote', async () => {
    const A = await main();
    const me = await withAccount(A);
    expect(codeOf(await clockOut(A, me.cookie))).toEqual([409, 'belum_masuk']);
    await put(A, me.worker.id, '2026-12-07', { status: 'izin' });
    expect(codeOf(await clockIn(A, me.cookie))).toEqual([409, 'sudah_tercatat']);
    expect(codeOf(await clockOut(A, me.cookie))).toEqual([409, 'belum_masuk']);
    const B = await main();
    const other = await withAccount(B);
    await clockIn(B, other.cookie);
    expect((await clockOut(B, other.cookie)).statusCode).toBe(200);
    expect(codeOf(await clockOut(B, other.cookie))).toEqual([409, 'sudah_pulang']);
  });

  it('is refused to an account that is not a worker, to the owner, and to a worker who stopped', async () => {
    const A = await main();
    const unlinked = await h.member(A.storeId, 'karyawan');
    expect(codeOf(await clockIn(A, unlinked.cookie))).toEqual([404, 'bukan_pekerja']);
    expect(codeOf(await h.request('GET', AT(A, '/me'), unlinked.cookie))).toEqual([404, 'bukan_pekerja']);
    expect(codeOf(await clockIn(A, A.cookie))).toEqual([404, 'bukan_pekerja']);
    const me = await withAccount(A);
    await h.request('PATCH', W(A, `/${me.worker.id}`), A.cookie, { active: false });
    expect(codeOf(await clockIn(A, me.cookie))).toEqual([409, 'pekerja_nonaktif']);
    expect((await h.request('GET', AT(A, '/me'), me.cookie)).statusCode).toBe(200);
  });

  it('stops working the moment the account is taken away from the stall', async () => {
    const A = await main();
    const me = await withAccount(A);
    await db().delete(h.s.memberships).where(and(eq(h.s.memberships.storeId, A.storeId), eq(h.s.memberships.userId, me.user.id)));
    const res = await clockIn(A, me.cookie);
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(await rows(me.worker.id)).toEqual([]);
  });

  it('sees only their own days, and Pemula can read but not record', async () => {
    const A = await main();
    const me = await withAccount(A);
    const colleague = await worker(A, { name: 'Rekan Lain' });
    await put(A, colleague.id, '2026-12-07', { status: 'hadir' });
    await clockIn(A, me.cookie);
    const mine = (await h.request('GET', AT(A, '/me'), me.cookie)).json();
    expect(mine).toMatchObject({ workerId: me.worker.id, name: 'Sri Berakun', today: '2026-12-07', todayRecord: { status: 'hadir', source: 'mandiri' } });
    expect(mine.days).toHaveLength(1);
    expect((await h.request('GET', W(A), me.cookie)).statusCode).toBe(403);
    await db().update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect((await h.request('GET', AT(A, '/me'), me.cookie)).statusCode).toBe(200);
    expect(codeOf(await clockOut(A, me.cookie))).toEqual([403, 'fitur_paket']);
  });
});

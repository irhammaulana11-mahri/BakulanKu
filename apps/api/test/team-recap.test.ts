/** Team stage 3: operating expense categories and the monthly team recap (owner only). */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
beforeEach(() => { h.clock.now = new Date('2026-12-07T05:00:00Z'); });
afterAll(() => h?.close());

async function main() {
  const store = await h.store(`rekap-${++n}`);
  await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const key = () => `kunci-${++n}-abcdefgh`;

describe('operating expense categories', () => {
  it.each(['listrik_air', 'kemasan', 'perawatan', 'pulsa_internet'])('records an expense in %s and shows it in the cash report', async (category) => {
    const A = await main();
    const res = await h.request('POST', U(A, '/expenses'), A.cookie, { category, amount: 45_000 }, { 'idempotency-key': key() });
    expect(res.statusCode).toBe(201);
    expect(res.json().category).toBe(category);
    const report = await h.request('GET', U(A, '/cash/report?from=2026-12-01&to=2026-12-31'), A.cookie);
    expect(report.json().outByCategory).toContainEqual({ category, amount: 45_000 });
  });

  it('still refuses gaji as a hand-written category', async () => {
    const A = await main();
    const res = await h.request('POST', U(A, '/expenses'), A.cookie, { category: 'gaji', amount: 1_000 }, { 'idempotency-key': key() });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /team/recap', () => {
  async function setup() {
    const A = await main();
    const w = (await h.request('POST', U(A, '/workers'), A.cookie, { name: 'Dina' })).json();
    await h.request('PUT', U(A, `/workers/${w.id}/pay-rule`), A.cookie, { kind: 'harian', amount: 80_000, effectiveFrom: '2026-11-01' });
    for (const date of ['2026-11-02', '2026-11-03']) await h.request('PUT', U(A, `/workers/${w.id}/attendance/${date}`), A.cookie, { status: 'hadir' });
    await h.request('PUT', U(A, `/workers/${w.id}/attendance/2026-11-04`), A.cookie, { status: 'sakit' });
    return { A, w };
  }

  it('sums attendance, pay, advances given and the advance still owed for one month', async () => {
    const { A, w } = await setup();
    const slip = await h.request('POST', U(A, '/payslips'), A.cookie, { workerId: w.id, from: '2026-11-02', to: '2026-11-04' }, { 'idempotency-key': key() });
    expect(slip.statusCode).toBe(201);
    const paid = slip.json().total as number;
    await h.request('POST', U(A, `/workers/${w.id}/advances`), A.cookie, { amount: 150_000, date: '2026-11-10' }, { 'idempotency-key': key() });
    await h.request('POST', U(A, `/workers/${w.id}/advances`), A.cookie, { amount: 50_000, date: '2026-12-01' }, { 'idempotency-key': key() });

    const res = await h.request('GET', U(A, '/team/recap?month=2026-11'), A.cookie);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.month).toBe('2026-11');
    expect(body.workers).toHaveLength(1);
    expect(body.workers[0]).toMatchObject({
      workerId: w.id, name: 'Dina', counts: expect.objectContaining({ hadir: 2, sakit: 1 }),
      paid, advancesGiven: 150_000, advanceBalance: 200_000,
    });
    expect(body.totals).toEqual({ paid, advancesGiven: 150_000, advanceBalance: 200_000 });
  });

  it('leaves out a cancelled slip', async () => {
    const { A, w } = await setup();
    const slip = (await h.request('POST', U(A, '/payslips'), A.cookie, { workerId: w.id, from: '2026-11-02', to: '2026-11-04' }, { 'idempotency-key': key() })).json();
    const cancel = await h.request('POST', U(A, `/payslips/${slip.id}/cancel`), A.cookie, { reason: 'Salah hitung' });
    expect(cancel.statusCode).toBe(200);
    const body = (await h.request('GET', U(A, '/team/recap?month=2026-11'), A.cookie)).json();
    expect(body.workers[0].paid).toBe(0);
  });

  it('is for the owner only, and a stall without workers gets an empty list', async () => {
    const A = await main();
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await h.request('GET', U(A, '/team/recap?month=2026-11'), staff.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', U(A, '/team/recap?month=2026-11'), A.cookie)).json()).toMatchObject({ workers: [], totals: { paid: 0, advancesGiven: 0, advanceBalance: 0 } });
    expect((await h.request('GET', U(A, '/team/recap?month=nope'), A.cookie)).statusCode).toBe(400);
  });

  it("never shows another stall's workers", async () => {
    const { w } = await setup();
    const B = await main();
    const body = (await h.request('GET', U(B, '/team/recap?month=2026-11'), B.cookie)).json();
    expect(body.workers.find((x: { workerId: string }) => x.workerId === w.id)).toBeUndefined();
  });
});

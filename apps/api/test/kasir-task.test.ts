/** TIM-1b: an employee linked to a worker may use the Kasir only while that worker's task is kasir and the worker is active. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
beforeEach(() => { h.clock.now = new Date('2026-12-07T05:00:00Z'); });
afterAll(() => h?.close());

async function main() {
  const store = await h.store(`kasir-${++n}`);
  await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const link = async (store: Store, task: string) => {
  const staff = await h.member(store.storeId, 'karyawan');
  const w = (await h.request('POST', U(store, '/workers'), store.cookie, { name: `Pekerja ${++n}`, task, userId: staff.user.id })).json();
  return { staff, w };
};
const openKasir = (store: Store, cookie: string) => h.request('GET', U(store, '/pos-bills'), cookie);
const patch = (store: Store, workerId: string, body: object) => h.request('PATCH', U(store, `/workers/${workerId}`), store.cookie, body);
const stores = async (cookie: string) => (await h.request('GET', '/v1/me', cookie)).json().stores as Array<{ storeId: string; permissions: string[] }>;

describe('Kasir by worker task', () => {
  it('lets an employee linked to a kasir worker use the Kasir', async () => {
    const A = await main();
    const { staff } = await link(A, 'kasir');
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(200);
    expect((await stores(staff.cookie)).find((x) => x.storeId === A.storeId)?.permissions).toContain('kasir.transaksi');
  });

  it('refuses the Kasir to an employee linked to a helper, and hides it from their permissions', async () => {
    const A = await main();
    const { staff } = await link(A, 'helper');
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(403);
    expect((await stores(staff.cookie)).find((x) => x.storeId === A.storeId)?.permissions).not.toContain('kasir.transaksi');
  });

  it('reads the task without caring about case and spaces', async () => {
    const A = await main();
    const { staff } = await link(A, '  Kasir ');
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(200);
  });

  it('leaves an employee who is not linked to any worker as before', async () => {
    const A = await main();
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(200);
  });

  it('follows a change of task at once, both ways', async () => {
    const A = await main();
    const { staff, w } = await link(A, 'helper');
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(403);
    expect((await patch(A, w.id, { task: 'kasir' })).statusCode).toBe(200);
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(200);
    expect((await patch(A, w.id, { task: 'penimbang' })).statusCode).toBe(200);
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(403);
  });

  it('refuses a stopped kasir worker, and an unlinked one gets the Kasir back as an ordinary employee', async () => {
    const A = await main();
    const { staff, w } = await link(A, 'kasir');
    expect((await patch(A, w.id, { active: false })).statusCode).toBe(200);
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(403);
    expect((await patch(A, w.id, { active: true })).statusCode).toBe(200);
    expect((await patch(A, w.id, { userId: null })).statusCode).toBe(200);
    expect((await openKasir(A, staff.cookie)).statusCode).toBe(200);
  });

  it('never limits the owner', async () => {
    const A = await main();
    await h.request('POST', U(A, '/workers'), A.cookie, { name: 'Pemilik sendiri', task: 'helper', userId: A.owner.id });
    expect((await openKasir(A, A.cookie)).statusCode).toBe(200);
  });
});

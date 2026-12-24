/** Team stage 1: the workers of a stall: who may add them, how many per plan, the link to an employee account, and what is audited. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}/workers${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
afterAll(() => h?.close());

async function main(plan: 'pemula' | 'pedagang' | 'juragan' = 'pedagang') {
  const store = await h.store(`tim-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const add = (store: Store, body: object = {}, cookie = store.cookie) => h.request('POST', U(store), cookie, { name: `Pekerja ${++n}`, ...body });
const audits = (store: Store, action: string, result: 'berhasil' | 'ditolak' = 'berhasil') => db().select().from(h.s.auditLogs)
  .where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.action, action), eq(h.s.auditLogs.result, result)));

describe('adding a worker', () => {
  it('makes a worker without an account, a helper working Monday to Saturday unless told otherwise, and audits it', async () => {
    const A = await main();
    const res = await add(A, { name: 'Tono Helper' });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ name: 'Tono Helper', task: 'helper', workDays: [1, 2, 3, 4, 5, 6], userId: null, active: true, linkedName: null });
    expect(await audits(A, 'pekerja.tambah')).toHaveLength(1);
  });

  it('is for the owner of a plan with the feature: Pemula is refused, and so is an employee', async () => {
    const small = await main('pemula');
    const refused = await add(small);
    expect([refused.statusCode, refused.json().error.code]).toEqual([403, 'fitur_paket']);
    const A = await main();
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await add(A, {}, staff.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', U(A), staff.cookie)).statusCode).toBe(403);
  });

  it.each([['pedagang', 5], ['juragan', 15]] as const)('stops at the limit of %s (%i active workers), the refusal audited', async (plan, limit) => {
    const A = await main(plan);
    for (let i = 0; i < limit; i += 1) expect((await add(A)).statusCode).toBe(201);
    const over = await add(A);
    expect([over.statusCode, over.json().error.code]).toEqual([409, 'batas_pekerja']);
    expect(await audits(A, 'pekerja.tambah', 'ditolak')).toHaveLength(1);
    const list = (await h.request('GET', U(A), A.cookie)).json();
    expect([list.limit, list.activeCount, list.items.length]).toEqual([limit, limit, limit]);
  });

  it('counts only the active ones against the limit, and counting again on reactivation', async () => {
    const A = await main();
    const made = [];
    for (let i = 0; i < 5; i += 1) made.push((await add(A)).json());
    expect((await h.request('PATCH', U(A, `/${made[0].id}`), A.cookie, { active: false })).statusCode).toBe(200);
    expect((await add(A)).statusCode).toBe(201);
    const back = await h.request('PATCH', U(A, `/${made[0].id}`), A.cookie, { active: true });
    expect([back.statusCode, back.json().error.code]).toEqual([409, 'batas_pekerja']);
  });
});

describe('linking an employee account', () => {
  it('links an employee of this stall, shows whose account it is, and refuses to link it twice', async () => {
    const A = await main();
    const staff = await h.member(A.storeId, 'karyawan');
    const made = await add(A, { name: 'Sri Kasir', task: 'kasir', userId: staff.user.id });
    expect(made.statusCode, made.body).toBe(201);
    expect(made.json()).toMatchObject({ userId: staff.user.id, linkedName: 'Karyawan', task: 'kasir' });
    const twice = await add(A, { userId: staff.user.id });
    expect([twice.statusCode, twice.json().error.code]).toEqual([409, 'akun_sudah_terhubung']);
  });

  it('refuses an account that does not work in this stall: the owner, another stall’s employee, or someone else', async () => {
    const A = await main();
    const B = await main();
    const other = await h.member(B.storeId, 'karyawan');
    for (const userId of [A.owner.id, other.user.id, crypto.randomUUID()]) {
      const res = await add(A, { userId });
      expect([res.statusCode, res.json().error.code], String(userId)).toEqual([400, 'bukan_karyawan_lapak']);
    }
  });

  it('releases the account with null, so it can be linked to someone else', async () => {
    const A = await main();
    const staff = await h.member(A.storeId, 'karyawan');
    const first = (await add(A, { userId: staff.user.id })).json();
    const freed = await h.request('PATCH', U(A, `/${first.id}`), A.cookie, { userId: null });
    expect(freed.json()).toMatchObject({ userId: null, linkedName: null });
    expect((await add(A, { userId: staff.user.id })).statusCode).toBe(201);
  });
});

describe('changing a worker', () => {
  it('changes name, task and days, and audits the old and the new', async () => {
    const A = await main();
    const w = (await add(A, { name: 'Lama Nama', task: 'helper' })).json();
    const res = await h.request('PATCH', U(A, `/${w.id}`), A.cookie, { name: 'Baru Nama', task: 'kasir', workDays: [1, 3, 5] });
    expect(res.json()).toMatchObject({ name: 'Baru Nama', task: 'kasir', workDays: [1, 3, 5] });
    const [entry] = await audits(A, 'pekerja.ubah');
    const changes = (entry!.detail as { changes: Record<string, { from: unknown; to: unknown }> }).changes;
    expect(changes.task).toEqual({ from: 'helper', to: 'kasir' });
    expect(changes.name).toEqual({ from: 'Lama Nama', to: 'Baru Nama' });
  });

  it('does not find a worker of another stall, and leaves it untouched', async () => {
    const A = await main();
    const B = await main();
    const w = (await add(B, { name: 'Milik B' })).json();
    const res = await h.request('PATCH', U(A, `/${w.id}`), A.cookie, { name: 'Dibajak A' });
    expect([res.statusCode, res.json().error.code]).toEqual([404, 'pekerja_tidak_ada']);
    expect((await h.request('GET', U(B), B.cookie)).json().items[0].name).toBe('Milik B');
  });

  it('can still be read after the plan falls back to Pemula, while writing is refused', async () => {
    const A = await main();
    const w = (await add(A)).json();
    await db().update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    const list = await h.request('GET', U(A), A.cookie);
    expect([list.statusCode, list.json().items.length, list.json().limit]).toEqual([200, 1, 0]);
    expect((await h.request('PATCH', U(A, `/${w.id}`), A.cookie, { name: 'Ganti Nama' })).json().error.code).toBe('fitur_paket');
    expect((await add(A)).json().error.code).toBe('fitur_paket');
  });
});

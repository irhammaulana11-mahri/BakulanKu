/** Feature 5: customers who may take goods on credit. Plan, permission and store boundaries, uniqueness, and the balance. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: Store, tail = '') => `/v1/merchant/stores/${store.storeId}/customers${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
afterAll(() => h?.close());

async function paid(plan: 'pemula' | 'pedagang' = 'pedagang') {
  const store = await h.store(`bon-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const add = (store: Store, body: object, cookie = store.cookie) => h.request('POST', U(store), cookie, body);
const owe = async (store: Store, customerId: string, kind: 'utang' | 'bayar', amount: number) => {
  await db().insert(h.s.receivables).values({ storeId: store.storeId, customerId, kind, amount, recordedBy: store.owner.id });
};

describe('customers', () => {
  it('are added with a name only, or with a number and a limit; the number comes back masked', async () => {
    const A = await paid();
    const plain = await add(A, { name: 'Bu Rina' });
    expect(plain.statusCode).toBe(201);
    expect(plain.json()).toMatchObject({ name: 'Bu Rina', phone: null, creditLimit: null, remindersOn: true, isActive: true, balance: 0 });
    const full = await add(A, { name: 'Pak Budi', phone: '081234567890', creditLimit: 200_000 });
    expect(full.statusCode).toBe(201);
    expect(full.json().creditLimit).toBe(200_000);
    expect(full.json().phone).not.toContain('1234567');
    expect(JSON.stringify(full.json())).not.toContain('081234567890');
  });

  it('refuse the same name (any case) or number twice in a store, but another store may reuse them', async () => {
    const A = await paid();
    const B = await paid();
    await add(A, { name: 'Bu Rina', phone: '081234500001' });
    expect((await add(A, { name: ' bu rina ' })).json().error.code).toBe('pelanggan_sudah_ada');
    expect((await add(A, { name: 'Lain', phone: '081234500001' })).json().error.code).toBe('nomor_dipakai');
    expect((await add(B, { name: 'Bu Rina', phone: '081234500001' })).statusCode).toBe(201);
  });

  it('show what they owe: debts minus payments, newest history first', async () => {
    const A = await paid();
    const c = (await add(A, { name: 'Bu Sari' })).json();
    await owe(A, c.id, 'utang', 30_000);
    await owe(A, c.id, 'utang', 20_000);
    await owe(A, c.id, 'bayar', 15_000);
    expect((await h.request('GET', U(A, `/${c.id}`), A.cookie)).json().balance).toBe(35_000);
    const history = (await h.request('GET', U(A, `/${c.id}/entries`), A.cookie)).json();
    expect(history.items.map((e: { kind: string; amount: number }) => [e.kind, e.amount])).toEqual([['bayar', 15_000], ['utang', 20_000], ['utang', 30_000]]);
  });

  it('list filters by name and by who still owes, and hides the switched-off ones unless asked', async () => {
    const A = await paid();
    const owing = (await add(A, { name: 'Berutang' })).json();
    const clear = (await add(A, { name: 'Lunas' })).json();
    const gone = (await add(A, { name: 'Berhenti' })).json();
    await owe(A, owing.id, 'utang', 9_000);
    await h.request('PATCH', U(A, `/${gone.id}`), A.cookie, { isActive: false });
    const names = async (query: string) => (await h.request('GET', U(A, query), A.cookie)).json().items.map((c: { name: string }) => c.name);
    expect(await names('')).toEqual(['Berutang', 'Lunas', 'Pak Darto']);
    expect(await names('?onlyOwing=true')).toEqual(['Berutang', 'Pak Darto']); // equal balances (9.000 each, one from the fixture) fall back to the name
    expect(await names('?q=lun')).toEqual(['Lunas']);
    expect(await names('?includeInactive=true')).toEqual(['Berhenti', 'Berutang', 'Lunas', 'Pak Darto']);
    expect(clear.id).toBeTruthy();
  });

  it('can be changed: limit set and removed, number removed, reminders switched off', async () => {
    const A = await paid();
    const c = (await add(A, { name: 'Pak Eko', phone: '081234500002', creditLimit: 100_000 })).json();
    const changed = await h.request('PATCH', U(A, `/${c.id}`), A.cookie, { creditLimit: null, phone: null, remindersOn: false });
    expect(changed.statusCode).toBe(200);
    expect(changed.json()).toMatchObject({ creditLimit: null, phone: null, remindersOn: false });
    expect((await h.request('PATCH', U(A, `/${c.id}`), A.cookie, {})).statusCode).toBe(400);
  });

  it('belong to their store only', async () => {
    const A = await paid();
    const B = await paid();
    const c = (await add(A, { name: 'Milik A' })).json();
    expect((await h.request('GET', U(B, `/${c.id}`), B.cookie)).statusCode).toBe(404);
    expect((await h.request('PATCH', U(B, `/${c.id}`), B.cookie, { name: 'Dibajak' })).statusCode).toBe(404);
    expect((await h.request('GET', U(B, `/${c.id}/entries`), B.cookie)).statusCode).toBe(404);
    expect((await h.request('GET', U(B), B.cookie)).json().items.map((x: { name: string }) => x.name)).not.toContain('Milik A');
  });

  it('need the Pedagang plan', async () => {
    const free = await paid('pemula');
    const res = await add(free, { name: 'Tidak bisa' });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('fitur_paket');
  });
});

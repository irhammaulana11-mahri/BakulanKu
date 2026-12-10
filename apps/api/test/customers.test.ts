/** Feature 5: customers who may take goods on credit. Plan, permission and store boundaries, uniqueness, and the balance. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, WEB, type Harness } from './harness';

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

const debt = (store: Store, id: string, amount: number, cookie = store.cookie, key = crypto.randomUUID()) =>
  h.request('POST', U(store, `/${id}/debts`), cookie, { amount }, { 'idempotency-key': key });
const pay = (store: Store, id: string, amount: number, cookie = store.cookie, key = crypto.randomUUID()) =>
  h.request('POST', U(store, `/${id}/payments`), cookie, { amount }, { 'idempotency-key': key });
const cashOf = (store: Store) => db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.storeId, store.storeId));
const mk = async (store: Store, body: object = {}) => (await add(store, { name: `Pelanggan ${++n}`, ...body })).json();

describe('giving bon', () => {
  it('adds to the balance and writes no cash (nothing was paid)', async () => {
    const A = await paid();
    const c = await mk(A);
    const before = (await cashOf(A)).length;
    const res = await debt(A, c.id, 25_000);
    expect(res.statusCode).toBe(201);
    expect(res.json().balance).toBe(25_000);
    expect((await cashOf(A)).length).toBe(before);
  });

  it('stops at the limit, counting what is already owed, and lets exactly the limit through', async () => {
    const A = await paid();
    const c = await mk(A, { creditLimit: 100_000 });
    expect((await debt(A, c.id, 60_000)).statusCode).toBe(201);
    const over = await debt(A, c.id, 40_001);
    expect(over.statusCode).toBe(409);
    expect(over.json().error.code).toBe('melebihi_batas_bon');
    expect((await debt(A, c.id, 40_000)).json().balance).toBe(100_000);
  });

  it('two at the same moment cannot both squeeze under the limit', async () => {
    const A = await paid();
    const c = await mk(A, { creditLimit: 50_000 });
    const results = await Promise.all([debt(A, c.id, 30_000), debt(A, c.id, 30_000)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });

  it('is refused for a switched-off customer, for another store\'s customer, and without bon.kelola', async () => {
    const A = await paid();
    const B = await paid();
    const c = await mk(A);
    await h.request('PATCH', U(A, `/${c.id}`), A.cookie, { isActive: false });
    expect((await debt(A, c.id, 1_000)).json().error.code).toBe('pelanggan_nonaktif');
    const other = await mk(A);
    expect((await debt(B, other.id, 1_000)).statusCode).toBe(404);
    const staff = await h.member(A.storeId, 'karyawan', {});
    expect((await debt(A, other.id, 1_000, staff.cookie)).statusCode).toBe(403);
  });
});

describe('paying bon', () => {
  it('counts the money in the cash book as "bayar_bon", in parts, until it is settled', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 50_000);
    const first = await pay(A, c.id, 20_000);
    expect(first.statusCode).toBe(201);
    expect(first.json().balance).toBe(30_000);
    expect((await pay(A, c.id, 30_000)).json().balance).toBe(0);
    const cash = (await cashOf(A)).filter((e) => e.source === 'bayar_bon');
    expect(cash.map((e) => [e.direction, e.amount]).sort()).toEqual([['masuk', 20_000], ['masuk', 30_000]]);
  });

  it('refuses more than what is owed and writes nothing', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 10_000);
    const before = (await cashOf(A)).length;
    const res = await pay(A, c.id, 10_001);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('melebihi_saldo');
    expect((await cashOf(A)).length).toBe(before);
    expect((await pay(A, (await mk(A)).id, 1)).json().error.code).toBe('melebihi_saldo');
  });

  it('two at the same moment cannot pay more than is owed', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 10_000);
    const results = await Promise.all([pay(A, c.id, 7_000), pay(A, c.id, 7_000)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });
});

describe('sending the same request twice', () => {
  it('records a bon once and answers the repeat the same way', async () => {
    const A = await paid();
    const c = await mk(A);
    const key = crypto.randomUUID();
    expect((await debt(A, c.id, 8_000, A.cookie, key)).statusCode).toBe(201);
    const again = await debt(A, c.id, 8_000, A.cookie, key);
    expect(again.statusCode).toBe(201);
    expect(again.json().balance).toBe(8_000);
    const other = await debt(A, c.id, 9_000, A.cookie, key);
    expect(other.statusCode).toBe(409);
    expect(other.json().error.code).toBe('kunci_dipakai');
  });

  it('takes a payment once, with one cash entry, even when sent at the same moment', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 20_000);
    const key = crypto.randomUUID();
    const results = await Promise.all([pay(A, c.id, 20_000, A.cookie, key), pay(A, c.id, 20_000, A.cookie, key)]);
    expect(results.map((r) => r.statusCode)).toEqual([201, 201]);
    expect(results.every((r) => r.json().balance === 0)).toBe(true);
    expect((await cashOf(A)).filter((e) => e.source === 'bayar_bon' && e.amount === 20_000)).toHaveLength(1);
  });

  it('refuses the same key for another note or another customer, but lets another store use it', async () => {
    const A = await paid();
    const B = await paid();
    const c = await mk(A);
    const other = await mk(A);
    const key = crypto.randomUUID();
    const send = (store: Store, id: string, note: string, k = key) =>
      h.request('POST', U(store, `/${id}/debts`), store.cookie, { amount: 2_000, note }, { 'idempotency-key': k });
    expect((await send(A, c.id, 'Beras')).statusCode).toBe(201);
    expect((await send(A, c.id, 'Gula')).json().error.code).toBe('kunci_dipakai');
    expect((await send(A, other.id, 'Beras')).json().error.code).toBe('kunci_dipakai');
    expect((await send(B, (await mk(B)).id, 'Beras')).statusCode).toBe(201);
  });

  it('answers a repeat of a payment that settled the bon', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 6_000);
    const key = crypto.randomUUID();
    expect((await pay(A, c.id, 6_000, A.cookie, key)).statusCode).toBe(201);
    const again = await pay(A, c.id, 6_000, A.cookie, key);
    expect(again.statusCode).toBe(201);
    expect(again.json().balance).toBe(0);
  });

  it('needs the key', async () => {
    const A = await paid();
    const c = await mk(A);
    const res = await h.app.inject({ method: 'POST', url: U(A, `/${c.id}/debts`), payload: { amount: 1_000 }, headers: { cookie: A.cookie, origin: WEB } });
    expect(res.statusCode).toBe(400);
  });
});

describe('cancelling an entry', () => {
  const reverse = (store: Store, id: string, entryId: string, reason = 'Salah catat', cookie = store.cookie) =>
    h.request('POST', U(store, `/${id}/entries/${entryId}/reverse`), cookie, { reason });
  const entries = async (store: Store, id: string) => (await h.request('GET', U(store, `/${id}/entries`), store.cookie)).json().items;
  const audits = (store: Store, result: 'berhasil' | 'ditolak') => db().select().from(h.s.auditLogs)
    .where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.action, 'bon.batal'), eq(h.s.auditLogs.result, result)));

  it('takes a wrong debt back with a mirror row and an audit record, and only once', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 15_000);
    const [row] = await entries(A, c.id);
    const res = await reverse(A, c.id, row.id);
    expect(res.statusCode).toBe(200);
    expect(res.json().balance).toBe(0);
    expect((await audits(A, 'berhasil')).length).toBe(1);
    const again = await reverse(A, c.id, row.id);
    expect(again.json().error.code).toBe('sudah_dibatalkan');
    expect((await audits(A, 'ditolak')).length).toBe(1);
    const mirror = (await entries(A, c.id)).find((e: { reversesId: string | null }) => e.reversesId === row.id);
    expect((await reverse(A, c.id, mirror.id)).json().error.code).toBe('catatan_pembalik');
  });

  it('takes a payment back together with its cash entry, and the balance comes back', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 40_000);
    await pay(A, c.id, 40_000);
    const payment = (await entries(A, c.id)).find((e: { kind: string }) => e.kind === 'bayar');
    const res = await reverse(A, c.id, payment.id, 'Uang tidak jadi diterima');
    expect(res.json().balance).toBe(40_000);
    const cash = (await cashOf(A)).filter((e) => e.source === 'bayar_bon' || (e.source === 'koreksi' && e.description === 'Uang tidak jadi diterima'));
    expect(cash.map((e) => [e.direction, e.amount]).sort()).toEqual([['keluar', 40_000], ['masuk', 40_000]]);
  });

  it('the cash book will not correct a bon payment on its own: that goes through the bon', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 9_000);
    await pay(A, c.id, 9_000);
    const cash = (await cashOf(A)).find((e) => e.source === 'bayar_bon' && e.amount === 9_000)!;
    const res = await h.request('POST', `/v1/merchant/stores/${A.storeId}/cash/entries/${cash.id}/reverse`, A.cookie, { reason: 'Coba langsung' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('batalkan_lewat_bon');
  });

  it('a made-up customer id is refused and still audited', async () => {
    const A = await paid();
    const res = await reverse(A, crypto.randomUUID(), crypto.randomUUID());
    expect(res.statusCode).toBe(404);
    expect((await audits(A, 'ditolak')).length).toBe(1);
  });

  it('will not cancel a debt that was paid in part', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 30_000);
    await pay(A, c.id, 10_000);
    const original = (await entries(A, c.id)).find((e: { kind: string }) => e.kind === 'utang');
    const res = await reverse(A, c.id, original.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('saldo_negatif');
    expect((await audits(A, 'ditolak')).length).toBe(1);
  });

  it('is for the owner only, and another store cannot touch it', async () => {
    const A = await paid();
    const B = await paid();
    const c = await mk(A);
    await debt(A, c.id, 5_000);
    const [row] = await entries(A, c.id);
    const staff = await h.member(A.storeId, 'karyawan', { 'kas.koreksi': true, 'bon.kelola': true });
    expect((await reverse(A, c.id, row.id, 'Coba', staff.cookie)).statusCode).toBe(403);
    expect((await reverse(B, c.id, row.id)).statusCode).toBe(404);
    expect((await h.request('GET', U(A, `/${c.id}`), A.cookie)).json().balance).toBe(5_000);
  });

  it('needs a reason', async () => {
    const A = await paid();
    const c = await mk(A);
    await debt(A, c.id, 5_000);
    const [row] = await entries(A, c.id);
    expect((await h.request('POST', U(A, `/${c.id}/entries/${row.id}/reverse`), A.cookie, {})).statusCode).toBe(400);
  });
});

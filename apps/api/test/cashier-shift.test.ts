/** RSP-3C: a cashier's shift. Open with a float, close with a count; the system works out the cash that should be there. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: Store, path = '') => `/v1/merchant/stores/${store.storeId}/shifts${path}`;
const E = (store: Store) => `/v1/merchant/stores/${store.storeId}/expenses`;
const key = () => `kunci-shift-${++n}-${Math.random().toString(36).slice(2)}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); }, 60_000);
afterAll(() => h?.close());

const fresh = () => h.store(`shift-${++n}`);
type Shift = {
  id: string; status: 'buka' | 'tutup'; cashierId: string; cashierName: string; openingFloat: number; expectedCash: number | null;
  countedCash: number | null; difference: number | null; nonCash: { qris: number; transfer: number; bon: number } | null; note: string | null; closedByName: string | null;
};
const open = (store: Store, openingFloat: number, cookie = store.cookie, idempotency = key()) =>
  h.request('POST', U(store), cookie, { openingFloat }, { 'idempotency-key': idempotency });
const close = (store: Store, id: string, countedCash: number, note?: string, cookie = store.cookie) =>
  h.request('POST', U(store, `/${id}/close`), cookie, note === undefined ? { countedCash } : { countedCash, note });
const opened = async (store: Store, openingFloat: number, cookie = store.cookie) => {
  const response = await open(store, openingFloat, cookie);
  expect(response.statusCode, response.body).toBe(201);
  return response.json() as Shift;
};
const closed = async (store: Store, id: string, countedCash: number, note?: string, cookie = store.cookie) => {
  const response = await close(store, id, countedCash, note, cookie);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as Shift;
};
const current = async (store: Store, cookie = store.cookie) => (await h.request('GET', U(store, '/current'), cookie)).json() as { shift: Shift | null; suggestedOpeningFloat: number | null };

/** Money moving in the cash book, at the moment of the call. */
const kas = (store: Store, direction: 'masuk' | 'keluar', amount: number, channel: 'tunai' | 'qris_di_lapak' | 'transfer') =>
  db().insert(h.s.cashEntries).values({ storeId: store.storeId, direction, amount, source: 'kasir', channel, date: '2026-12-25' });
const expense = (store: Store, amount: number, channel?: 'tunai' | 'non_tunai') =>
  h.request('POST', E(store), store.cookie, { category: 'transport', amount, ...(channel ? { channel } : {}) }, { 'idempotency-key': key() });

describe('opening a shift', () => {
  it('opens with a float, shows as the current shift, and refuses a second open one in the same store', async () => {
    const store = await fresh();
    expect(await current(store)).toEqual({ shift: null, suggestedOpeningFloat: null });
    const shift = await opened(store, 150_000);
    expect(shift).toMatchObject({ status: 'buka', openingFloat: 150_000, expectedCash: null, countedCash: null, difference: null, nonCash: null });
    expect((await current(store)).shift?.id).toBe(shift.id);
    const again = await open(store, 10_000);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('shift_sudah_buka');
  });

  it('answers a retry with the same key by the same shift', async () => {
    const store = await fresh();
    const k = key();
    const first = (await open(store, 50_000, store.cookie, k)).json() as Shift;
    const retry = await open(store, 50_000, store.cookie, k);
    expect(retry.statusCode).toBe(201);
    expect((retry.json() as Shift).id).toBe(first.id);
    const other = await open(store, 70_000, store.cookie, k);
    expect(other.statusCode).toBe(409);
    expect(other.json().error.code).toBe('kunci_dipakai');
  });

  it('writes the opening to the audit log', async () => {
    const store = await fresh();
    const shift = await opened(store, 1_000);
    const rows = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.action, 'shift.buka')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ objectId: shift.id, result: 'berhasil', category: 'keuangan' });
  });
});

describe('closing a shift', () => {
  it('works out the cash that should be in the drawer: float, cash in, cash out; non-cash money stays out of it', async () => {
    const store = await fresh();
    await kas(store, 'masuk', 999_000, 'tunai'); // before the shift: not counted
    const shift = await opened(store, 100_000);
    await kas(store, 'masuk', 50_000, 'tunai');
    await kas(store, 'masuk', 10_000, 'tunai');
    await kas(store, 'masuk', 40_000, 'qris_di_lapak');
    await kas(store, 'masuk', 5_000, 'transfer');
    await kas(store, 'keluar', 8_000, 'tunai'); // a cash sale given back
    expect((await expense(store, 20_000)).statusCode).toBe(201); // from the drawer, by default
    expect((await expense(store, 30_000, 'non_tunai')).statusCode).toBe(201); // by transfer: the drawer is untouched
    const customer = (await db().insert(h.s.customers).values({ storeId: store.storeId, name: 'Bu Rina' }).returning())[0]!;
    await db().insert(h.s.receivables).values({ storeId: store.storeId, customerId: customer.id, kind: 'utang', amount: 15_000, recordedBy: store.owner.id });

    // 100.000 + 50.000 + 10.000 - 8.000 - 20.000
    const result = await closed(store, shift.id, 132_000);
    expect(result).toMatchObject({ status: 'tutup', expectedCash: 132_000, countedCash: 132_000, difference: 0, nonCash: { qris: 40_000, transfer: 5_000, bon: 15_000 } });
    expect((await current(store)).shift).toBeNull();
  });

  it('puts a cash expense that was voided back into the drawer', async () => {
    const store = await fresh();
    const shift = await opened(store, 100_000);
    const made = (await expense(store, 25_000)).json() as { id: string };
    const voided = await h.request('POST', `${E(store)}/${made.id}/void`, store.cookie, { reason: 'Salah catat' });
    expect(voided.statusCode, voided.body).toBe(200);
    expect(await closed(store, shift.id, 100_000)).toMatchObject({ expectedCash: 100_000, difference: 0 });
  });

  it('records a shortfall or a surplus against the cashier, and asks why', async () => {
    const store = await fresh();
    const shift = await opened(store, 100_000);
    await kas(store, 'masuk', 20_000, 'tunai');
    const without = await close(store, shift.id, 115_000);
    expect(without.statusCode).toBe(400);
    expect(without.json().error.code).toBe('catatan_wajib');
    expect((await close(store, shift.id, 115_000, '   ')).statusCode).toBe(400);
    expect((await current(store)).shift?.status).toBe('buka');
    const result = await closed(store, shift.id, 115_000, 'Uang kembalian salah');
    expect(result).toMatchObject({ expectedCash: 120_000, countedCash: 115_000, difference: -5_000, note: 'Uang kembalian salah' });
    const surplus = await opened(store, 0);
    expect((await closed(store, surplus.id, 3_000, 'Ada titipan pembeli')).difference).toBe(3_000);
  });

  it('is final: a closed shift cannot be closed again with other figures, but a repeat of the same close answers the same', async () => {
    const store = await fresh();
    const shift = await opened(store, 10_000);
    await closed(store, shift.id, 10_000);
    expect((await close(store, shift.id, 10_000)).statusCode).toBe(200);
    const other = await close(store, shift.id, 9_000, 'Ubah');
    expect(other.statusCode).toBe(409);
    expect(other.json().error.code).toBe('shift_sudah_ditutup');
    await expect(db().update(h.s.cashierShifts).set({ countedCash: 1 }).where(eq(h.s.cashierShifts.id, shift.id))).rejects.toThrow();
  });

  it('writes the cash book nothing: a difference is corrected on purpose, in the cash book', async () => {
    const store = await fresh();
    const before = await db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.storeId, store.storeId));
    const shift = await opened(store, 100_000);
    await closed(store, shift.id, 90_000, 'Hilang');
    expect(await db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.storeId, store.storeId))).toHaveLength(before.length);
    const rows = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.action, 'shift.tutup')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ objectId: shift.id, result: 'berhasil' });
    expect(rows[0]!.detail).toMatchObject({ difference: -10_000 });
  });

  it('is counted blind: the open shift never shows the expected cash', async () => {
    const store = await fresh();
    const shift = await opened(store, 5_000);
    await kas(store, 'masuk', 7_000, 'tunai');
    expect((await current(store)).shift).toMatchObject({ id: shift.id, expectedCash: null });
  });
});

describe('handing over between two cashiers', () => {
  it('offers the last count as the next float, and keeps each cashier\'s difference on their own name', async () => {
    const store = await fresh();
    const a = await h.member(store.storeId, 'karyawan');
    const b = await h.member(store.storeId, 'karyawan');
    const shiftA = await opened(store, 100_000, a.cookie);
    expect(shiftA.cashierName).toBe('Karyawan');
    await kas(store, 'masuk', 30_000, 'tunai');
    const closedA = await closed(store, shiftA.id, 125_000, 'Kurang 5 ribu', a.cookie);
    expect(closedA.difference).toBe(-5_000);

    expect((await current(store, b.cookie)).suggestedOpeningFloat).toBe(125_000);
    const shiftB = await opened(store, 125_000, b.cookie);
    expect(shiftB.cashierId).toBe(b.user.id);
    expect(shiftB.cashierId).not.toBe(shiftA.cashierId);
    await kas(store, 'masuk', 10_000, 'tunai');
    expect(await closed(store, shiftB.id, 135_000, undefined, b.cookie)).toMatchObject({ difference: 0, expectedCash: 135_000 });
  });

  it('lets only the cashier who opened a shift, or the owner, close it, and writes a refusal down', async () => {
    const store = await fresh();
    const a = await h.member(store.storeId, 'karyawan');
    const b = await h.member(store.storeId, 'karyawan');
    const shift = await opened(store, 10_000, a.cookie);
    const refused = await close(store, shift.id, 10_000, undefined, b.cookie);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('bukan_shiftmu');
    const rows = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.action, 'shift.tutup')));
    expect(rows.map((r) => r.result)).toEqual(['ditolak']);
    const byOwner = await closed(store, shift.id, 10_000, undefined, store.cookie);
    expect(byOwner).toMatchObject({ cashierId: a.user.id, closedByName: expect.any(String) });
    expect(byOwner.closedByName).not.toBe(byOwner.cashierName);
  });
});

describe('who may do what', () => {
  it('needs the Kasir permission to open, close or look at the current shift, and the owner (cash report permission) for the history', async () => {
    const store = await fresh();
    const staff = await h.member(store.storeId, 'karyawan');
    const customer = await h.member(store.storeId, 'pembeli');
    expect((await h.request('GET', U(store, '/current'), customer.cookie)).statusCode).toBe(404);
    expect((await open(store, 1, customer.cookie)).statusCode).toBe(404);
    expect((await h.request('GET', U(store), staff.cookie)).statusCode).toBe(403);
    expect((await h.request('GET', U(store), store.cookie)).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: U(store, '/current') })).statusCode).toBe(401);
    // The cash report permission is the owner's alone, whatever an employee is granted.
    const grantedStaff = await h.member(store.storeId, 'karyawan', { 'kas.lihat_laporan': true });
    expect((await h.request('GET', U(store), grantedStaff.cookie)).statusCode).toBe(403);
  });

  it('lists every shift, newest first, with the figures and the people', async () => {
    const store = await fresh();
    const a = await h.member(store.storeId, 'karyawan');
    const first = await opened(store, 1_000, a.cookie);
    await closed(store, first.id, 1_000, undefined, a.cookie);
    const second = await opened(store, 2_000);
    const list = (await h.request('GET', U(store), store.cookie)).json() as { items: Shift[]; nextCursor: string | null };
    expect(list.items.map((s) => s.id)).toEqual([second.id, first.id]);
    expect(list.items[1]).toMatchObject({ cashierName: 'Karyawan', status: 'tutup', difference: 0 });
    expect(list.nextCursor).toBeNull();
    expect((await h.request('GET', U(store, '?limit=1'), store.cookie)).json().nextCursor).not.toBeNull();
  });

  it('never shows another store its shifts, nor lets it close them', async () => {
    const mine = await fresh(), other = await fresh();
    const shift = await opened(mine, 1_000);
    expect((await h.request('GET', U(other), other.cookie)).json().items).toEqual([]);
    expect((await current(other)).shift).toBeNull();
    expect((await close(other, shift.id, 1_000)).statusCode).toBe(404);
    expect((await h.request('POST', U(mine, `/${shift.id}/close`), other.cookie, { countedCash: 1_000 })).statusCode).toBe(404);
  });

  it('validates the figures', async () => {
    const store = await fresh();
    expect((await open(store, -1)).statusCode).toBe(400);
    expect((await open(store, 1_000_000_001)).statusCode).toBe(400);
    const shift = await opened(store, 0);
    expect((await close(store, shift.id, -5)).statusCode).toBe(400);
    expect((await h.request('POST', U(store, `/${shift.id}/close`), store.cookie, { countedCash: 5, extra: 1 })).statusCode).toBe(400);
  });
});

describe('expenses and their channel', () => {
  it('records `tunai` unless told otherwise, and shows the channel', async () => {
    const store = await fresh();
    expect((await expense(store, 1_000)).json().channel).toBe('tunai');
    expect((await expense(store, 2_000, 'non_tunai')).json().channel).toBe('non_tunai');
    expect((await h.request('POST', E(store), store.cookie, { category: 'transport', amount: 1_000, channel: 'kartu' }, { 'idempotency-key': key() })).statusCode).toBe(400);
  });
});

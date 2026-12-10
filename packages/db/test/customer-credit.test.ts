/** Feature 5 schema (migration 0018): customers, stores kept apart, the bon ledger, and the reminder functions for the worker. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;
let n = 0;
const asA = (): DbContext => ({ userId: A.owner.id, storeId: A.storeId });
const asB = (): DbContext => ({ userId: B.owner.id, storeId: B.storeId });

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'bon-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'bon-b', market!.id);
});
afterAll(async () => t?.drop());

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};
const customer = (who = A, values: Partial<typeof s.customers.$inferInsert> = {}) => t.owner.db.insert(s.customers)
  .values({ storeId: who.storeId, name: `Pelanggan ${++n}`, ...values }).returning().then((rows) => rows[0]!);
/** A ledger row at a given time, written as the owner so the test controls the clock. */
const entry = (who: typeof A, customerId: string, kind: 'utang' | 'bayar', amount: number, at: string, reversesId?: string) =>
  t.owner.db.insert(s.receivables).values({
    storeId: who.storeId, customerId, kind, amount, recordedBy: who.owner.id, createdAt: new Date(at), reversesId,
  }).returning().then((rows) => rows[0]!);

describe('customers', () => {
  it('need a name, a well-formed number if any, and a positive limit', async () => {
    await rejects(customer(A, { name: '  ' }), /pelanggan_nama_diisi/);
    await rejects(customer(A, { phone: '0812345' }), /pelanggan_no_wa_format/);
    await rejects(customer(A, { creditLimit: 0 }), /pelanggan_batas_positif/);
    expect((await customer(A, { phone: null, creditLimit: null })).phone).toBeNull();
  });

  it('are unique by name (ignoring case and spaces) and by number inside a store, not across stores', async () => {
    await customer(A, { name: 'Bu Rina', phone: '+6281200001111' });
    await rejects(customer(A, { name: '  bu rina ' }), /pelanggan_nama_unik/);
    await rejects(customer(A, { phone: '+6281200001111' }), /pelanggan_no_wa_unik/);
    await customer(A, { name: 'Tanpa nomor 1' });
    await customer(A, { name: 'Tanpa nomor 2' });
    await customer(B, { name: 'Bu Rina', phone: '+6281200001111' });
  });

  it('can be read and changed by their own store only, and never deleted', async () => {
    const mine = await customer(A);
    const seenByB = await withContext(t.app.db, asB(), (tx) => tx.select().from(s.customers).where(eq(s.customers.id, mine.id)));
    expect(seenByB).toEqual([]);
    const changed = await withContext(t.app.db, asB(), (tx) => tx.update(s.customers).set({ name: 'Dibajak' }).where(eq(s.customers.id, mine.id)).returning());
    expect(changed).toEqual([]);
    await withContext(t.app.db, asA(), (tx) => tx.update(s.customers).set({ creditLimit: 500_000, remindersOn: false }).where(eq(s.customers.id, mine.id)));
    expect((await t.owner.db.select().from(s.customers).where(eq(s.customers.id, mine.id)))[0]).toMatchObject({ creditLimit: 500_000, remindersOn: false });
    await rejects(withContext(t.app.db, asA(), (tx) => tx.delete(s.customers).where(eq(s.customers.id, mine.id))), /permission denied|tidak boleh|append-only|immutable/i);
    await rejects(withContext(t.app.db, asA(), (tx) => tx.update(s.customers).set({ storeId: B.storeId }).where(eq(s.customers.id, mine.id))), /permission denied/);
  });

  it('cannot get a bon from another store\'s customer', async () => {
    const theirs = await customer(B);
    await rejects(withContext(t.app.db, asA(), (tx) => tx.insert(s.receivables).values({
      storeId: A.storeId, customerId: theirs.id, kind: 'utang', amount: 1000, recordedBy: A.owner.id,
    })), /piutang_pelanggan_fk|violates foreign key/);
  });
});

describe('the ledger', () => {
  it('stays append-only and a reversal must mirror an entry', async () => {
    const c = await customer(A);
    const debt = await entry(A, c.id, 'utang', 5_000, '2026-12-01T03:00:00Z');
    await rejects(t.owner.db.update(s.receivables).set({ amount: 1 }).where(eq(s.receivables.id, debt.id)), /append|immutable|tidak boleh|cannot/i);
    await rejects(entry(A, c.id, 'bayar', 4_000, '2026-12-02T03:00:00Z', debt.id), /invalid reversal/);
    await entry(A, c.id, 'bayar', 5_000, '2026-12-02T03:00:00Z', debt.id);
  });

  it('refuses a reversal written against another customer, even of the same store', async () => {
    const one = await customer(A);
    const other = await customer(A);
    const debt = await entry(A, one.id, 'utang', 7_000, '2026-12-03T03:00:00Z');
    await rejects(entry(A, other.id, 'bayar', 7_000, '2026-12-03T04:00:00Z', debt.id), /invalid reversal/);
  });
});

describe('the link between a payment and its cash entry', () => {
  const cash = (who: typeof A, values: Partial<typeof s.cashEntries.$inferInsert>) => t.owner.db.insert(s.cashEntries)
    .values({ storeId: who.storeId, direction: 'masuk', amount: 4_000, source: 'bayar_bon', date: '2026-12-10', recordedBy: who.owner.id, ...values }).returning();

  it('is required for bon payments, and only they carry it', async () => {
    const c = await customer(A);
    const payment = await entry(A, c.id, 'bayar', 4_000, '2026-12-10T03:00:00Z');
    await rejects(cash(A, {}), /kas_bayar_bon_piutang/);
    await rejects(cash(A, { source: 'kasir', receivableId: payment.id }), /kas_bayar_bon_piutang/);
    expect((await cash(A, { receivableId: payment.id }))[0]!.receivableId).toBe(payment.id);
  });

  it('is one cash entry per payment, and cannot point at another store\'s payment', async () => {
    const c = await customer(A);
    const payment = await entry(A, c.id, 'bayar', 4_000, '2026-12-10T04:00:00Z');
    await cash(A, { receivableId: payment.id });
    await rejects(cash(A, { receivableId: payment.id }), /kas_sekali_per_piutang/);
    const another = await entry(A, c.id, 'bayar', 4_000, '2026-12-10T05:00:00Z');
    await rejects(cash(B, { receivableId: another.id }), /kas_piutang_fk|violates foreign key/);
  });

  it('keeps a bon request key once per store', async () => {
    const c = await customer(A);
    const key = `k-${++n}`;
    await t.owner.db.insert(s.receivables).values({ storeId: A.storeId, customerId: c.id, kind: 'utang', amount: 1_000, recordedBy: A.owner.id, idempotencyKey: key });
    await rejects(t.owner.db.insert(s.receivables).values({ storeId: A.storeId, customerId: c.id, kind: 'utang', amount: 1_000, recordedBy: A.owner.id, idempotencyKey: key }), /piutang_idempotensi/);
  });
});

describe('the reminder functions (worker only)', () => {
  const due = (now: string) => t.worker.pool.query<{ pelanggan_id: string; urutan: number; saldo: string; no_wa: string }>(
    'select * from bon_perlu_diingatkan($1)', [now]).then((r) => r.rows);
  const mark = (c: { id: string }, cycle: string, seq: number, outcome = 'terkirim', sentAt = cycle, who = A) => t.worker.pool.query(
    'select tandai_pengingat_bon($1, $2, $3, $4, $5, $6)', [who.storeId, c.id, cycle, seq, outcome, sentAt]);
  const dueFor = async (c: { id: string }, now: string) => (await due(now)).filter((row) => row.pelanggan_id === c.id);

  it('is due 3 days after the debt, again 3 days after each reminder, three times at most', async () => {
    const c = await customer(A, { phone: `+62812${String(30_000_000 + n).slice(0, 8)}` });
    const cycle = '2027-01-01T03:00:00Z';
    await entry(A, c.id, 'utang', 12_000, cycle);
    expect(await dueFor(c, '2027-01-03T03:00:00Z')).toEqual([]);
    expect((await dueFor(c, '2027-01-04T03:00:00Z'))[0]).toMatchObject({ urutan: 1, saldo: '12000' });
    await mark(c, cycle, 1, 'terkirim', '2027-01-04T03:00:00Z');
    await mark(c, cycle, 1, 'terkirim', '2027-01-04T03:00:00Z'); // repeating changes nothing
    expect(await dueFor(c, '2027-01-04T04:00:00Z')).toEqual([]);
    const second = await dueFor(c, '2027-01-08T00:00:00Z');
    expect(second[0]!.urutan).toBe(2);
    await mark(c, cycle, 2, 'gagal', '2027-01-08T00:00:00Z');
    await mark(c, cycle, 3, 'terkirim', '2027-01-12T00:00:00Z');
    expect(await dueFor(c, '2027-03-01T00:00:00Z')).toEqual([]);
  });

  it('stops when paid, starts a new cycle with a new debt, and skips what must not be reminded', async () => {
    const c = await customer(A, { phone: `+62813${String(40_000_000 + n).slice(0, 8)}` });
    const first = '2027-02-01T03:00:00Z';
    await entry(A, c.id, 'utang', 10_000, first);
    await entry(A, c.id, 'bayar', 4_000, '2027-02-02T03:00:00Z');
    expect((await dueFor(c, '2027-02-05T00:00:00Z'))[0]).toMatchObject({ urutan: 1, saldo: '6000' });
    await entry(A, c.id, 'bayar', 6_000, '2027-02-03T03:00:00Z');
    expect(await dueFor(c, '2027-02-10T00:00:00Z')).toEqual([]);
    await entry(A, c.id, 'utang', 3_000, '2027-02-20T03:00:00Z');
    const again = await dueFor(c, '2027-02-24T00:00:00Z');
    expect(again[0]).toMatchObject({ urutan: 1, saldo: '3000' });

    const quiet = await customer(A, { phone: `+62814${String(50_000_000 + n).slice(0, 8)}`, remindersOn: false });
    const noNumber = await customer(A, {});
    const inactive = await customer(A, { phone: `+62815${String(60_000_000 + n).slice(0, 8)}`, isActive: false });
    for (const x of [quiet, noNumber, inactive]) await entry(A, x.id, 'utang', 1_000, '2027-02-01T03:00:00Z');
    const ids = (await due('2027-03-30T00:00:00Z')).map((row) => row.pelanggan_id);
    for (const x of [quiet, noNumber, inactive]) expect(ids).not.toContain(x.id);
  });

  it('a cycle does not start from a debt that was reversed', async () => {
    const c = await customer(A, { phone: `+62818${String(90_000_000 + n).slice(0, 8)}` });
    const wrong = await entry(A, c.id, 'utang', 2_000, '2027-06-01T03:00:00Z');
    await entry(A, c.id, 'utang', 3_000, '2027-06-10T03:00:00Z');
    await entry(A, c.id, 'bayar', 2_000, '2027-06-11T03:00:00Z', wrong.id);
    expect(await dueFor(c, '2027-06-12T00:00:00Z')).toEqual([]);
    expect((await dueFor(c, '2027-06-13T03:00:01Z'))[0]).toMatchObject({ urutan: 1, saldo: '3000' });
  });

  it('a reversed debt is not owed, and only the worker login may run the functions', async () => {
    const c = await customer(A, { phone: `+62816${String(70_000_000 + n).slice(0, 8)}` });
    const debt = await entry(A, c.id, 'utang', 8_000, '2027-04-01T03:00:00Z');
    await entry(A, c.id, 'bayar', 8_000, '2027-04-01T04:00:00Z', debt.id);
    expect(await dueFor(c, '2027-04-30T00:00:00Z')).toEqual([]);
    await rejects(t.app.pool.query('select * from bon_perlu_diingatkan(now())'), /permission denied/);
    await rejects(t.app.pool.query('select tandai_pengingat_bon($1, $2, now(), 1, $3, now())', [A.storeId, c.id, 'terkirim']), /permission denied/);
    await rejects(t.app.pool.query('select * from pengingat_bon'), /permission denied/);
  });

  it('refuses a fourth reminder, a wrong outcome, and a rewrite of the log', async () => {
    const c = await customer(A, { phone: `+62817${String(80_000_000 + n).slice(0, 8)}` });
    await rejects(mark(c, '2027-05-01T00:00:00Z', 4), /pengingat_bon_urutan/);
    await rejects(mark(c, '2027-05-01T00:00:00Z', 1, 'mungkin'), /pengingat_bon_hasil/);
    await mark(c, '2027-05-01T00:00:00Z', 1);
    await rejects(t.owner.db.execute(sql`update pengingat_bon set hasil = 'gagal' where pelanggan_id = ${c.id}`), /append|immutable|tidak boleh|cannot/i);
    await rejects(t.owner.db.execute(sql`delete from pengingat_bon where pelanggan_id = ${c.id}`), /append|immutable|tidak boleh|cannot/i);
  });
});

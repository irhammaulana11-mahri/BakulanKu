/**
 * W-07d stage 3b, migration 0014: invoices are written by an admin only and only move forward; prices and the platform account
 * are an admin's alone; an owner reads the platform account only through a function, only with an unpaid invoice.
 */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let storeA: string;
let storeB: string;
let ownerA: string;
let ownerB: string;
let staffA: string;
let admin: string;

type Tx = Parameters<Parameters<typeof withContext>[2]>[0];
const as = <T>(userId: string, work: (tx: Tx) => Promise<T>, storeId?: string) =>
  withContext(t.app.db, storeId ? { userId, storeId } : { userId }, work);
const causeOf = (promise: Promise<unknown>) =>
  promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const newInvoice = (storeId: string, start: string, extra: Partial<typeof s.invoices.$inferInsert> = {}) => ({
  storeId, plan: 'pedagang' as const, amount: 29000, periodStart: start, periodEnd: '2099-01-01', dueDate: start, ...extra,
});

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  const a = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  const b = await createStoreWithData(t.owner.db, 'toko-b', market.id);
  storeA = a.storeId; storeB = b.storeId; ownerA = a.owner.id; ownerB = b.owner.id;
  admin = (await createUser(t.owner.db, 'Admin', true)).id;
  staffA = (await createUser(t.owner.db, 'Karyawan')).id;
  await t.owner.db.insert(s.memberships).values({ userId: staffA, storeId: storeA, role: 'karyawan' });
});
afterAll(async () => t?.drop());

describe('who may write an invoice', () => {
  it('lets an admin issue one, and records the cycle', async () => {
    const [row] = await as(admin, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-01-01', { cycle: 'tahunan' })).returning());
    expect(row).toMatchObject({ status: 'belum_dibayar', cycle: 'tahunan' });
  });

  it.each([['an owner', () => ownerA], ['an employee', () => staffA]])('refuses %s', async (_name, who) => {
    const cause = await causeOf(as(who(), (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-02-01')), storeA));
    expect(cause).toMatch(/row-level security|permission denied/);
  });

  it('refuses a user with no store at all, and an owner of another store', async () => {
    expect(await causeOf(as(staffA, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-02-01'))))).toMatch(/row-level security|permission denied/);
    expect(await causeOf(as(ownerB, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-02-01')), storeB))).toMatch(/row-level security|permission denied/);
  });

  it('refuses an amount of 0 or less', async () => {
    expect(await causeOf(as(admin, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-03-01', { amount: 0 }))))).toMatch(/tagihan_positif|check/);
  });

  it('allows one live invoice per store and period, and the same period again once the first is cancelled', async () => {
    await as(admin, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-04-01')));
    expect(await causeOf(as(admin, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-04-01'))))).toMatch(/tagihan_per_periode|duplicate/);
    await as(admin, (tx) => tx.update(s.invoices).set({ status: 'batal' }).where(sql`toko_id = ${storeA} and periode_mulai = '2027-04-01'`));
    await as(admin, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-04-01')));
    // A paid one blocks the period too.
    await as(admin, (tx) => tx.update(s.invoices).set({ status: 'lunas', paidAt: new Date() }).where(sql`toko_id = ${storeA} and periode_mulai = '2027-04-01' and status = 'belum_dibayar'`));
    expect(await causeOf(as(admin, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2027-04-01'))))).toMatch(/tagihan_per_periode|duplicate/);
  });
});

describe('an invoice only moves forward', () => {
  const issue = async (start: string) => (await as(admin, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, start)).returning()))[0]!;
  const set = (id: string, values: Partial<typeof s.invoices.$inferInsert>) =>
    as(admin, (tx) => tx.update(s.invoices).set(values).where(eq(s.invoices.id, id)));

  it('goes from unpaid to paid, with the time and the reference', async () => {
    const row = await issue('2027-05-01');
    await set(row.id, { status: 'lunas', paidAt: new Date(), manualReference: 'TRF-1' });
    const [now] = await t.owner.db.select().from(s.invoices).where(eq(s.invoices.id, row.id));
    expect(now).toMatchObject({ status: 'lunas', manualReference: 'TRF-1' });
  });

  it('refuses paid without a time, and a time without paid', async () => {
    const a = await issue('2027-06-01');
    expect(await causeOf(set(a.id, { status: 'lunas' }))).toMatch(/tagihan_lunas_berwaktu|check/);
    expect(await causeOf(set(a.id, { status: 'batal', paidAt: new Date() }))).toMatch(/tagihan_lunas_berwaktu|check/);
  });

  it('refuses any change to a paid or cancelled invoice', async () => {
    const paid = await issue('2027-07-01');
    await set(paid.id, { status: 'lunas', paidAt: new Date() });
    for (const values of [{ status: 'batal' as const, paidAt: null }, { status: 'belum_dibayar' as const, paidAt: null }, { manualReference: 'ubah' }]) {
      expect(await causeOf(set(paid.id, values))).toMatch(/can no longer change/);
    }
    const cancelled = await issue('2027-08-01');
    await set(cancelled.id, { status: 'batal' });
    expect(await causeOf(set(cancelled.id, { status: 'lunas', paidAt: new Date() }))).toMatch(/can no longer change/);
  });

  it('refuses an unpaid invoice staying unpaid with other changes, and to be moved back', async () => {
    const row = await issue('2027-09-01');
    expect(await causeOf(set(row.id, { manualReference: 'x' }))).toMatch(/only become paid or cancelled/);
  });

  it('cannot change the amount, the plan or the period, only the three columns of settling', async () => {
    const row = await issue('2027-10-01');
    for (const values of [{ amount: 1 }, { plan: 'juragan' as const }, { periodStart: '2027-11-01' }, { storeId: storeB }]) {
      expect(await causeOf(set(row.id, values))).toMatch(/permission denied/);
    }
  });

  it('is never deleted, not even by the table owner', async () => {
    const row = await issue('2027-11-01');
    expect(await causeOf(t.owner.db.delete(s.invoices).where(eq(s.invoices.id, row.id)))).toMatch(/not deleted/);
    expect(await causeOf(t.owner.pool.query('truncate tagihan'))).toMatch(/not deleted|referenced in a foreign key/);
    expect(await causeOf(as(admin, (tx) => tx.delete(s.invoices).where(eq(s.invoices.id, row.id))))).toMatch(/permission denied/);
  });

  it('an owner cannot settle their own invoice', async () => {
    const row = await issue('2027-12-01');
    const result = await as(ownerA, (tx) => tx.update(s.invoices).set({ status: 'lunas', paidAt: new Date() }).where(eq(s.invoices.id, row.id)).returning(), storeA)
      .then((r) => r.length, (e: { cause?: Error }) => e.cause?.message);
    expect(result === 0 || /permission|row-level/.test(String(result))).toBe(true);
    const [now] = await t.owner.db.select().from(s.invoices).where(eq(s.invoices.id, row.id));
    expect(now!.status).toBe('belum_dibayar');
  });
});

describe('prices', () => {
  it('start from the PRD: monthly prices set, yearly empty', async () => {
    const rows = await as(admin, (tx) => tx.select().from(s.planPrices));
    const map = Object.fromEntries(rows.map((r) => [`${r.plan}/${r.cycle}`, r.price]));
    expect(map).toEqual({ 'pedagang/bulanan': 29000, 'pedagang/tahunan': null, 'juragan/bulanan': 59000, 'juragan/tahunan': null });
  });

  it('are read and changed by an admin only, who has to be the one named as changer', async () => {
    const set = (userId: string, by: string) => as(userId, (tx) => tx.update(s.planPrices)
      .set({ price: 290000, updatedBy: by }).where(sql`paket = 'pedagang' and siklus = 'tahunan'`).returning());
    expect(await set(admin, admin)).toHaveLength(1);
    expect(await causeOf(set(admin, ownerA))).toMatch(/row-level security/);
    expect(await as(ownerA, (tx) => tx.select().from(s.planPrices), storeA)).toHaveLength(0);
    expect(await as(ownerA, (tx) => tx.update(s.planPrices).set({ price: 1, updatedBy: ownerA }).returning(), storeA)).toHaveLength(0);
    expect(await causeOf(as(admin, (tx) => tx.insert(s.planPrices).values({ plan: 'pedagang', cycle: 'bulanan', price: 1 })))).toMatch(/permission denied/);
    expect(await causeOf(as(admin, (tx) => tx.delete(s.planPrices)))).toMatch(/permission denied/);
  });

  it('stay within limits, and Pemula has none', async () => {
    const set = (price: number) => as(admin, (tx) => tx.update(s.planPrices).set({ price, updatedBy: admin }).where(sql`paket = 'juragan' and siklus = 'tahunan'`));
    expect(await causeOf(set(-1))).toMatch(/harga_paket_batas|check/);
    expect(await causeOf(set(100_000_001))).toMatch(/harga_paket_batas|check/);
    expect(await causeOf(t.owner.db.insert(s.planPrices).values({ plan: 'pemula', cycle: 'bulanan', price: 0 }))).toMatch(/harga_paket_berbayar|check/);
  });
});

describe('the platform bank account', () => {
  it('starts as one empty row, which an admin can fill and nobody else can read or change', async () => {
    const [row] = await as(admin, (tx) => tx.select().from(s.platformBankAccount));
    expect(row).toMatchObject({ id: 1, bankName: null, accountNumber: null });
    const fill = (userId: string, by: string) => as(userId, (tx) => tx.update(s.platformBankAccount)
      .set({ bankName: 'BCA', accountNumber: '1234567890', accountHolder: 'PT Contoh', updatedBy: by }).returning());
    expect(await fill(admin, admin)).toHaveLength(1);
    expect(await as(ownerA, (tx) => tx.select().from(s.platformBankAccount), storeA)).toHaveLength(0);
    expect(await as(staffA, (tx) => tx.select().from(s.platformBankAccount), storeA)).toHaveLength(0);
    expect(await fill(ownerA, ownerA)).toHaveLength(0);
  });

  it('is only one row, whole or empty, with a number of digits only', async () => {
    expect(await causeOf(t.owner.db.insert(s.platformBankAccount).values({ id: 2 }))).toMatch(/rekening_platform_satu_baris|check/);
    expect(await causeOf(as(admin, (tx) => tx.update(s.platformBankAccount).set({ accountNumber: null, updatedBy: admin })))).toMatch(/rekening_platform_lengkap|check/);
    expect(await causeOf(as(admin, (tx) => tx.update(s.platformBankAccount).set({ accountNumber: '12 34', updatedBy: admin })))).toMatch(/rekening_platform_nomor|check/);
    expect(await causeOf(as(admin, (tx) => tx.delete(s.platformBankAccount)))).toMatch(/permission denied/);
  });
});

describe('where an owner transfers to (rekening_platform_untuk_toko)', () => {
  const ask = (userId: string, storeId: string, target = storeId) =>
    as(userId, async (tx) => (await tx.execute(sql`select * from rekening_platform_untuk_toko(${target})`)).rows, storeId);

  it('gives the account to the owner while the store has an unpaid invoice', async () => {
    const rows = await ask(ownerA, storeA);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toMatchObject({ bank: 'BCA', nomor_rekening: '1234567890', nama_pemilik: 'PT Contoh' });
  });

  it('gives nothing to a store without an unpaid invoice', async () => {
    // The fixture gives every store an unpaid invoice: cancel the one of store B, the way only the table owner can.
    await t.owner.pool.query('alter table tagihan disable trigger tagihan_maju');
    await t.owner.pool.query(`update tagihan set status = 'batal' where toko_id = $1`, [storeB]);
    await t.owner.pool.query('alter table tagihan enable trigger tagihan_maju');
    expect(await ask(ownerB, storeB)).toHaveLength(0);
  });

  it('gives nothing to an employee, to an owner asking for another store, or to an admin', async () => {
    expect(await ask(staffA, storeA)).toHaveLength(0);
    expect(await ask(ownerB, storeB, storeA)).toHaveLength(0);
    expect(await as(admin, async (tx) => (await tx.execute(sql`select * from rekening_platform_untuk_toko(${storeA})`)).rows)).toHaveLength(0);
  });

  it('gives nothing once every invoice is paid or cancelled, and nothing while the account is empty', async () => {
    await t.owner.pool.query(`alter table tagihan disable trigger tagihan_maju`);
    await t.owner.pool.query(`update tagihan set status = 'batal' where toko_id = $1 and status = 'belum_dibayar'`, [storeA]);
    await t.owner.pool.query(`alter table tagihan enable trigger tagihan_maju`);
    expect(await ask(ownerA, storeA)).toHaveLength(0);
    await as(admin, (tx) => tx.insert(s.invoices).values(newInvoice(storeA, '2030-01-01')));
    expect(await ask(ownerA, storeA)).toHaveLength(1);
    await t.owner.pool.query(`update rekening_platform set bank = null, nomor_rekening = null, nama_pemilik = null`);
    expect(await ask(ownerA, storeA)).toHaveLength(0);
  });

  it('cannot be run by a user with no context at all', async () => {
    const rows = await withContext(t.app.db, {}, async (tx) => (await tx.execute(sql`select * from rekening_platform_untuk_toko(${storeA})`)).rows);
    expect(rows).toHaveLength(0);
  });
});

describe('adding a period (tambah_periode)', () => {
  const plus = async (from: string, cycle: 'bulanan' | 'tahunan', zone = 'UTC') => {
    const client = await t.owner.pool.connect();
    try {
      await client.query(`set time zone '${zone}'`);
      const { rows } = await client.query<{ d: Date }>(`select tambah_periode($1::timestamptz, $2) as d`, [from, cycle]);
      return rows[0]!.d.toISOString();
    } finally { client.release(); }
  };

  it.each<[string, 'bulanan' | 'tahunan', string]>([
    ['2027-01-31T00:00:00Z', 'bulanan', '2027-02-28T00:00:00.000Z'],
    ['2028-01-31T00:00:00Z', 'bulanan', '2028-02-29T00:00:00.000Z'],
    ['2027-12-15T10:00:00Z', 'bulanan', '2028-01-15T10:00:00.000Z'],
    ['2028-02-29T00:00:00Z', 'tahunan', '2029-02-28T00:00:00.000Z'],
    ['2027-03-10T05:30:00Z', 'tahunan', '2028-03-10T05:30:00.000Z'],
  ])('%s + %s = %s', async (from, cycle, expected) => {
    expect(await plus(from, cycle)).toBe(expected);
  });

  it('does not depend on the session time zone (a daylight saving change inside the month)', async () => {
    const utc = await plus('2027-03-01T12:00:00Z', 'bulanan', 'UTC');
    expect(await plus('2027-03-01T12:00:00Z', 'bulanan', 'America/New_York')).toBe(utc);
    expect(await plus('2027-03-01T12:00:00Z', 'bulanan', 'Asia/Jakarta')).toBe(utc);
  });

  it('adds to a date the same way', async () => {
    const { rows } = await t.owner.pool.query(`select tambah_periode_tanggal('2027-01-31', 'bulanan')::text as a, tambah_periode_tanggal('2028-02-29', 'tahunan')::text as b`);
    expect(rows[0]).toEqual({ a: '2027-02-28', b: '2029-02-28' });
  });
});

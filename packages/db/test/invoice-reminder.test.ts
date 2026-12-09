/**
 * W-07d stage 3b-4, migration 0015: which unpaid invoices are due a reminder. The functions are for the worker login only,
 * return nothing beyond what a message needs, and the table behind them is out of reach of the API role.
 */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let storeId: string;
let ownerPhone: string;
let seq = 0;

/** Noon in Jakarta on the given date. */
const at = (date: string) => `${date}T05:00:00Z`;
const due = (sinceTransaction: string, jenis?: string) =>
  t.worker.pool.query<{ tagihan_id: string; jenis: string }>('select * from tagihan_perlu_diingatkan($1)', [sinceTransaction])
    .then((r) => (jenis ? r.rows.filter((row) => row.jenis === jenis) : r.rows));
const invoice = async (dueDate: string, status: 'belum_dibayar' | 'lunas' | 'batal' = 'belum_dibayar') => {
  const start = `2100-${String(++seq).padStart(2, '0')}-01`;
  const [row] = await t.owner.db.insert(s.invoices).values({
    storeId, plan: 'pedagang', amount: 29000, periodStart: start, periodEnd: '2101-01-01', dueDate,
  }).returning();
  if (status !== 'belum_dibayar') {
    await t.owner.db.execute(sql`update tagihan set status = ${status}, dibayar_pada = ${status === 'lunas' ? sql`now()` : null} where id = ${row!.id}`);
  }
  return row!.id;
};

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  const a = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  storeId = a.storeId;
  ownerPhone = a.owner.phone;
});
afterAll(async () => t?.drop());

describe('who is due a reminder', () => {
  it('nobody before the day after the due date, h1 on days 1 to 4, h5 on days 5 to 9, nobody from day 10', async () => {
    const id = await invoice('2027-03-10');
    const kinds = async (date: string) => (await due(at(date))).filter((r) => r.tagihan_id === id).map((r) => r.jenis);
    expect(await kinds('2027-03-09')).toEqual([]);
    expect(await kinds('2027-03-10')).toEqual([]);
    expect(await kinds('2027-03-11')).toEqual(['h1']);
    expect(await kinds('2027-03-14')).toEqual(['h1']);
    expect(await kinds('2027-03-15')).toEqual(['h5']);
    expect(await kinds('2027-03-19')).toEqual(['h5']);
    expect(await kinds('2027-03-20')).toEqual([]);
  });

  it('counts the day in Jakarta time, not UTC', async () => {
    const id = await invoice('2027-04-10');
    // 17:30 UTC on the 10th is already the 11th in Jakarta.
    expect((await due('2027-04-10T17:30:00Z')).some((r) => r.tagihan_id === id)).toBe(true);
    expect((await due('2027-04-10T16:30:00Z')).some((r) => r.tagihan_id === id)).toBe(false);
  });

  it('counts the day in the store\'s own time zone', async () => {
    await t.owner.pool.query("update toko set zona_waktu = 'Asia/Makassar' where id = $1", [storeId]);
    try {
      const id = await invoice('2027-09-10');
      // 16:30 UTC on the 10th is 23:30 in Jakarta but already 00:30 on the 11th in Makassar.
      expect((await due('2027-09-10T16:30:00Z')).some((r) => r.tagihan_id === id)).toBe(true);
    } finally {
      await t.owner.pool.query("update toko set zona_waktu = 'Asia/Jakarta' where id = $1", [storeId]);
    }
  });

  it('returns only what a message needs, with the owner number and the store name', async () => {
    const id = await invoice('2027-05-10');
    const [row] = (await t.worker.pool.query('select * from tagihan_perlu_diingatkan($1)', [at('2027-05-11')])).rows.filter((r) => r.tagihan_id === id);
    expect(Object.keys(row).sort()).toEqual(['jatuh_tempo', 'jenis', 'jumlah', 'nama_toko', 'no_wa', 'tagihan_id']);
    expect(row).toMatchObject({ no_wa: ownerPhone, nama_toko: 'toko-a', jumlah: '29000', jenis: 'h1', jatuh_tempo: '2027-05-10' });
  });

  it.each(['lunas', 'batal'] as const)('skips an invoice that is %s', async (status) => {
    const id = await invoice('2027-06-10', status);
    expect((await due(at('2027-06-11'))).some((r) => r.tagihan_id === id)).toBe(false);
  });

  it('stops offering a reminder once it is recorded, and recording twice changes nothing', async () => {
    const id = await invoice('2027-07-10');
    await t.worker.pool.query('select tandai_pengingat($1, $2)', [id, 'h1']);
    await t.worker.pool.query('select tandai_pengingat($1, $2)', [id, 'h1']);
    expect((await due(at('2027-07-11'))).some((r) => r.tagihan_id === id)).toBe(false);
    expect((await t.owner.pool.query('select count(*)::int as n from pengingat_tagihan where tagihan_id = $1', [id])).rows[0].n).toBe(1);
    // h5 is still to come.
    expect((await due(at('2027-07-15'), 'h5')).some((r) => r.tagihan_id === id)).toBe(true);
  });

  it('refuses a kind other than h1 and h5', async () => {
    const id = await invoice('2027-08-10');
    await expect(t.worker.pool.query('select tandai_pengingat($1, $2)', [id, 'h10'])).rejects.toThrow(/pengingat_tagihan_jenis/);
  });
});

describe('who may reach it', () => {
  it('refuses the API login both functions and the table', async () => {
    await expect(t.app.pool.query('select * from tagihan_perlu_diingatkan(now())')).rejects.toThrow(/permission denied for function/);
    await expect(t.app.pool.query("select tandai_pengingat(gen_random_uuid(), 'h1')")).rejects.toThrow(/permission denied for function/);
    await expect(t.app.pool.query('select * from pengingat_tagihan')).rejects.toThrow(/permission denied for table/);
  });

  it('lets the worker login run the functions but not read the table directly', async () => {
    await expect(t.worker.pool.query('select * from tagihan_perlu_diingatkan(now())')).resolves.toBeDefined();
    await expect(t.worker.pool.query('select * from pengingat_tagihan')).rejects.toThrow(/permission denied for table/);
  });

  it('has row-level security on, with no policy', async () => {
    const r = await t.owner.pool.query(`select relrowsecurity, (select count(*)::int from pg_policy where polrelid = c.oid) as policies from pg_class c where relname = 'pengingat_tagihan'`);
    expect(r.rows[0]).toEqual({ relrowsecurity: true, policies: 0 });
  });
});

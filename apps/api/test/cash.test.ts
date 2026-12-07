/** T25: reading the cash book, the day's summary, and the owner's correction by a reversing entry. */
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;

beforeAll(async () => {
  h = await createHarness();
  await h.t.owner.db.execute(sql`create function gagal_uji() returns trigger language plpgsql as
    $$ begin raise exception 'gagal untuk uji'; end $$`);
});
afterAll(() => h?.close());

const db = () => h.t.owner.db;
let stores = 0;
/** A fresh store for each test, so totals are exact. It starts with one Rp5.000 expense on 7 Dec. */
const newStore = () => h.store(`buku-${++stores}`);

type Entry = {
  id: string; direction: string; amount: number; source: string; channel: string | null; orderId: string | null;
  expenseId: string | null; reversesId: string | null; description: string | null; date: string;
};

const entries = (store: Store, query = '', cookie = store.cookie) =>
  h.request('GET', `${M(store.storeId)}/cash/entries${query}`, cookie);
const summary = (store: Store, query = '', cookie = store.cookie) =>
  h.request('GET', `${M(store.storeId)}/cash/summary${query}`, cookie);
const reverse = (store: Store, entryId: string, payload: object = { reason: 'Salah catat' }, cookie = store.cookie) =>
  h.request('POST', `${M(store.storeId)}/cash/entries/${entryId}/reverse`, cookie, payload);

/** Money in from a finished order, as a pickup writes it. */
async function income(store: Store, amount: number, date = '2026-12-07') {
  const order = await orderIn(store, 'selesai', amount);
  const [entry] = await db().insert(h.s.cashEntries).values({
    storeId: store.storeId, direction: 'masuk', amount, source: 'pesanan', channel: 'tunai', orderId: order.id, date,
    recordedBy: store.owner.id,
  }).returning();
  return entry!;
}

type Status = 'baru' | 'konfirmasi_harga' | 'menunggu_bayar' | 'bayar_saat_ambil' | 'disiapkan' | 'siap_diambil' | 'selesai' | 'dibatalkan';
async function orderIn(store: Store, status: Status, total: number) {
  const [order] = await db().insert(h.s.orders).values({
    storeId: store.storeId, buyerName: 'Bu Sri', buyerPhone: '+6281200000001', source: 'web', status,
    estimatedTotal: total, finalTotal: status === 'baru' ? null : total, trackingTokenHash: crypto.randomUUID(),
  }).returning();
  return order!;
}

const reversalsOf = (entryId: string) => db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.reversesId, entryId));
const audits = (objectId: string, result: 'berhasil' | 'ditolak') => db().select().from(h.s.auditLogs)
  .where(and(eq(h.s.auditLogs.objectId, objectId), eq(h.s.auditLogs.result, result)));

describe('reading the cash book', () => {
  it('lists entries newest date first, with where each one came from', async () => {
    const store = await newStore();
    const sale = await income(store, 20000, '2026-12-06');
    const response = await entries(store);
    expect(response.statusCode).toBe(200);
    expect(response.json().nextCursor).toBeNull();
    expect(response.json().items).toEqual([
      expect.objectContaining({ id: store.cashId, direction: 'keluar', amount: 5000, source: 'pengeluaran',
        expenseId: store.expenseId, orderId: null, channel: null, reversesId: null, date: '2026-12-07' }),
      { id: sale.id, direction: 'masuk', amount: 20000, source: 'pesanan', channel: 'tunai', orderId: sale.orderId,
        expenseId: null, reversesId: null, description: null, date: '2026-12-06', createdAt: expect.any(String) },
    ]);
  });

  it('narrows to a date range and pages through it', async () => {
    const store = await newStore();
    await income(store, 1000, '2026-12-01');
    await income(store, 2000, '2026-12-02');
    await income(store, 3000, '2026-12-03');
    const amounts = (body: { items: Entry[] }) => body.items.map((e) => e.amount);

    const first = (await entries(store, '?from=2026-12-01&to=2026-12-03&limit=2')).json();
    expect(amounts(first)).toEqual([3000, 2000]);
    const second = (await entries(store, `?from=2026-12-01&to=2026-12-03&limit=2&cursor=${first.nextCursor}`)).json();
    expect(amounts(second)).toEqual([1000]);
    expect(second.nextCursor).toBeNull();

    const backwards = await entries(store, '?from=2026-12-03&to=2026-12-01');
    expect(backwards.statusCode).toBe(400);
    expect(backwards.json().error.code).toBe('rentang_tanggal');
  });
});

describe('the day summary', () => {
  it('is for today in the store’s time zone unless a date is given', async () => {
    const store = await newStore();
    await income(store, 30000);
    await income(store, 12000);
    await income(store, 99000, '2026-12-06');
    expect((await summary(store)).json()).toEqual(
      { date: '2026-12-07', moneyIn: 42000, moneyOut: 5000, net: 37000, unpaidOrders: 0 });
    expect((await summary(store, '?date=2026-12-06')).json()).toMatchObject({ moneyIn: 99000, moneyOut: 0, net: 99000 });
    expect((await summary(store, '?date=2026-01-01')).json()).toMatchObject({ moneyIn: 0, moneyOut: 0, net: 0 });

    await db().update(h.s.stores).set({ timezone: 'Asia/Jayapura' }).where(eq(h.s.stores.id, store.storeId));
    h.clock.now = new Date('2026-12-07T16:30:00Z');
    try {
      expect((await summary(store)).json()).toMatchObject({ date: '2026-12-08', moneyIn: 0 });
    } finally {
      h.clock.now = new Date('2026-12-07T05:00:00Z');
    }
  });

  it('takes a correction off the side it corrects, never adding to the other one', async () => {
    const store = await newStore();
    const sale = await income(store, 30000);
    await income(store, 8000);
    await h.request('POST', `${M(store.storeId)}/expenses/${store.expenseId}/void`, store.cookie, { reason: 'Salah catat' });
    expect((await reverse(store, sale.id)).statusCode).toBe(201);
    expect((await summary(store)).json()).toMatchObject({ moneyIn: 8000, moneyOut: 0, net: 8000 });
  });

  it('can end the day with more money out than in', async () => {
    const store = await newStore();
    expect((await summary(store)).json()).toMatchObject({ moneyIn: 0, moneyOut: 5000, net: -5000 });
  });

  it('counts as unpaid only orders with an agreed price that nobody has paid yet', async () => {
    const store = await newStore();
    await orderIn(store, 'menunggu_bayar', 1000);
    await orderIn(store, 'bayar_saat_ambil', 2000);
    await orderIn(store, 'disiapkan', 4000);
    await orderIn(store, 'siap_diambil', 8000);
    const paid = await orderIn(store, 'disiapkan', 16000);
    await db().insert(h.s.payments).values(
      { storeId: store.storeId, orderId: paid.id, channel: 'qris_online', status: 'lunas', amount: 16000 });
    await orderIn(store, 'konfirmasi_harga', 32000);
    await orderIn(store, 'selesai', 64000);
    await orderIn(store, 'dibatalkan', 128000);
    expect((await summary(store)).json().unpaidOrders).toBe(15000);
  });
});

describe('who may read', () => {
  it('needs kas.lihat_laporan, which staff cannot be given', async () => {
    const store = await newStore();
    const staff = await h.member(store.storeId, 'karyawan', { 'kas.lihat_laporan': true, 'pengeluaran.catat': true });
    for (const read of [entries, summary]) {
      const refused = await read(store, '', staff.cookie);
      expect(refused.statusCode).toBe(403);
      expect(refused.json().error.code).toBe('tidak_diizinkan');
      expect((await read(store)).statusCode).toBe(200);
    }
  });

  it('hides one store’s money from another', async () => {
    const [mine, theirs] = [await newStore(), await newStore()];
    for (const read of [entries, summary]) {
      const response = await h.request('GET',
        `${M(mine.storeId)}/cash/${read === entries ? 'entries' : 'summary'}`, theirs.cookie);
      expect(response.statusCode).toBe(404);
    }
    expect((await entries(theirs)).json().items.map((e: Entry) => e.id)).toEqual([theirs.cashId]);
  });
});

describe('correcting an entry', () => {
  it('adds a mirrored entry on the same date, leaves the original, and is audited', async () => {
    const store = await newStore();
    const sale = await income(store, 25000, '2026-12-05');
    const response = await reverse(store, sale.id, { reason: 'Pembeli batal ambil' });
    expect(response.statusCode).toBe(201);
    const expected = {
      direction: 'keluar', amount: 25000, source: 'koreksi', channel: 'tunai', orderId: sale.orderId, expenseId: null,
      reversesId: sale.id, description: 'Pembeli batal ambil', date: '2026-12-05',
    };
    expect(response.json()).toMatchObject(expected);
    expect(await reversalsOf(sale.id)).toEqual([
      expect.objectContaining({ id: response.json().id, storeId: store.storeId, recordedBy: store.owner.id }),
    ]);
    const [original] = await db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.id, sale.id));
    expect(original).toEqual(sale);
    expect(await audits(sale.id, 'berhasil')).toEqual([expect.objectContaining({
      action: 'kas.koreksi', category: 'keuangan', storeId: store.storeId, actorUserId: store.owner.id,
      objectType: 'kas', reason: 'Pembeli batal ambil',
    })]);
  });

  it('is the owner’s alone, even for staff given the permission, and the attempt is audited', async () => {
    const store = await newStore();
    const sale = await income(store, 25000);
    const staff = await h.member(store.storeId, 'karyawan', { 'kas.koreksi': true, 'kas.lihat_laporan': true });
    const response = await reverse(store, sale.id, { reason: 'Mau coba' }, staff.cookie);
    expect(response.statusCode).toBe(403);
    expect(await reversalsOf(sale.id)).toEqual([]);
    const refused = await db().select().from(h.s.auditLogs)
      .where(and(eq(h.s.auditLogs.actorUserId, staff.user.id), eq(h.s.auditLogs.result, 'ditolak')));
    expect(refused).toEqual([expect.objectContaining({ action: 'kas.koreksi', storeId: store.storeId })]);
  });

  it('happens once, also when two taps arrive together', async () => {
    const store = await newStore();
    const sale = await income(store, 25000);
    const answers = await Promise.all(Array.from({ length: 4 }, () => reverse(store, sale.id)));
    expect(answers.map((a) => a.statusCode).sort()).toEqual([201, 409, 409, 409]);
    expect(answers.find((a) => a.statusCode === 409)!.json().error.code).toBe('sudah_dikoreksi');
    expect(await reversalsOf(sale.id)).toHaveLength(1);
    expect(await audits(sale.id, 'ditolak')).toHaveLength(3);
  });

  it('does not correct a correction', async () => {
    const store = await newStore();
    const sale = await income(store, 25000);
    const correction = (await reverse(store, sale.id)).json() as Entry;
    const response = await reverse(store, correction.id);
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('baris_koreksi');
    expect(await reversalsOf(correction.id)).toEqual([]);
    expect(await audits(correction.id, 'ditolak')).toHaveLength(1);
  });

  it('sends an expense back to the expense list, so the two never disagree', async () => {
    const store = await newStore();
    const response = await reverse(store, store.cashId);
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toEqual({
      code: 'batalkan_lewat_pengeluaran', message: expect.stringMatching(/pengeluaran/i),
    });
    expect(await reversalsOf(store.cashId)).toEqual([]);
    expect(await audits(store.cashId, 'ditolak')).toHaveLength(1);
  });

  it('does not find another store’s entry', async () => {
    const [mine, theirs] = [await newStore(), await newStore()];
    const sale = await income(mine, 25000);
    const response = await reverse(theirs, sale.id);
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('transaksi_tidak_ada');
    expect(await reversalsOf(sale.id)).toEqual([]);
  });

  it('needs a reason', async () => {
    const store = await newStore();
    const sale = await income(store, 25000);
    for (const payload of [{}, { reason: ' ab ' }, { reason: 'x'.repeat(301) }]) {
      expect((await reverse(store, sale.id, payload)).statusCode, JSON.stringify(payload)).toBe(400);
    }
    expect(await reversalsOf(sale.id)).toEqual([]);
  });

  it('is all or nothing: without the audit row there is no correction', async () => {
    const store = await newStore();
    const sale = await income(store, 25000);
    await db().execute(sql`create trigger gagal_uji before insert on audit_log for each row
      when (new.aksi = 'kas.koreksi') execute function gagal_uji()`);
    try {
      expect((await reverse(store, sale.id)).statusCode).toBe(500);
    } finally {
      await db().execute(sql`drop trigger gagal_uji on audit_log`);
    }
    expect(await reversalsOf(sale.id)).toEqual([]);
  });
});

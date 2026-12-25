/** T24: an expense and its money out are written together; voiding adds a reversing cash entry, never an edit. */
import { Writable } from 'node:stream';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
const NOON_7_DEC = new Date('2026-12-07T05:00:00Z');

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('kas-a');
  B = await h.store('kas-b');
  await h.t.owner.db.execute(sql`create function gagal_uji() returns trigger language plpgsql as
    $$ begin raise exception 'gagal untuk uji'; end $$`);
});
afterAll(() => h?.close());

type Expense = { id: string; category: string; amount: number; note: string | null; date: string; voidedAt: string | null };

const record = (body: object, store = A, cookie = store.cookie, headers: Record<string, string> = {}) =>
  h.request('POST', `${M(store.storeId)}/expenses`, cookie, body, headers);
const recorded = async (body: object, store = A) => {
  const response = await record(body, store);
  expect(response.statusCode).toBe(201);
  return response.json() as Expense;
};
const list = (query = '', store = A, cookie = store.cookie) => h.request('GET', `${M(store.storeId)}/expenses${query}`, cookie);
const voidIt = (expenseId: string, payload: object = { reason: 'Salah catat' }, store = A, cookie = store.cookie) =>
  h.request('POST', `${M(store.storeId)}/expenses/${expenseId}/void`, cookie, payload);

const db = () => h.t.owner.db;
const cashFor = (expenseId: string) => db().select().from(h.s.cashEntries).where(eq(h.s.cashEntries.expenseId, expenseId));
const expenseRow = async (id: string) => (await db().select().from(h.s.expenses).where(eq(h.s.expenses.id, id)))[0]!;
const expensesWithAmount = (amount: number) => db().select().from(h.s.expenses).where(eq(h.s.expenses.amount, amount));
const auditsOf = (objectId: string, result: 'berhasil' | 'ditolak' = 'berhasil') => db().select().from(h.s.auditLogs)
  .where(and(eq(h.s.auditLogs.objectId, objectId), eq(h.s.auditLogs.result, result)));

/** Makes the database refuse matching inserts into `table` while `run` runs, to prove a request is all or nothing. */
async function refusingInserts(table: 'kas' | 'audit_log', when: string, run: () => Promise<void>) {
  await db().execute(sql.raw(`create trigger gagal_uji before insert on ${table} for each row when (${when})
    execute function gagal_uji()`));
  try {
    await run();
  } finally {
    await db().execute(sql.raw(`drop trigger gagal_uji on ${table}`));
  }
}

async function at<T>(iso: string, run: () => Promise<T>): Promise<T> {
  h.clock.now = new Date(iso);
  try {
    return await run();
  } finally {
    h.clock.now = NOON_7_DEC;
  }
}

describe('recording an expense', () => {
  it('writes the expense and its money out in the cash book', async () => {
    const response = await record({ category: 'transport', amount: 25000, note: 'Ojek ke pasar induk' });
    expect(response.statusCode).toBe(201);
    const expense = response.json() as Expense;
    expect(expense).toEqual({
      id: expect.any(String), category: 'transport', amount: 25000, note: 'Ojek ke pasar induk', date: '2026-12-07', channel: 'tunai',
      voidedAt: null, createdAt: expect.any(String),
    });
    expect(await expenseRow(expense.id)).toMatchObject({ storeId: A.storeId, recordedBy: A.owner.id, voidedAt: null });
    const cash = await cashFor(expense.id);
    expect(cash).toHaveLength(1);
    expect(cash[0]).toMatchObject({
      storeId: A.storeId, direction: 'keluar', amount: 25000, source: 'pengeluaran', reversesId: null,
      date: '2026-12-07', recordedBy: A.owner.id, description: 'Ojek ke pasar induk',
    });
  });

  it('is all or nothing: when the cash entry cannot be written, the expense is not kept', async () => {
    await refusingInserts('kas', 'new.jumlah = 13013', async () => {
      const response = await record({ category: 'lainnya', amount: 13013 });
      expect(response.statusCode).toBe(500);
    });
    expect(await expensesWithAmount(13013)).toEqual([]);
  });

  it('dates follow the store’s own time zone; past dates are fine, future ones are refused', async () => {
    await db().update(h.s.stores).set({ timezone: 'Asia/Jayapura' }).where(eq(h.s.stores.id, B.storeId));
    try {
      // 23:30 on 7 Dec in Jakarta, already 01:30 on 8 Dec in Jayapura.
      await at('2026-12-07T16:30:00Z', async () => {
        expect((await recorded({ category: 'retribusi', amount: 2000 })).date).toBe('2026-12-07');
        const east = await recorded({ category: 'retribusi', amount: 2000 }, B);
        expect(east.date).toBe('2026-12-08');
        expect((await cashFor(east.id))[0]!.date).toBe('2026-12-08');
        expect((await record({ category: 'kulakan', amount: 7000, date: '2026-12-08' })).json().error.code).toBe('tanggal_nanti');
        expect((await record({ category: 'kulakan', amount: 7000, date: '2026-12-08' }, B)).statusCode).toBe(201);
      });
    } finally {
      await db().update(h.s.stores).set({ timezone: 'Asia/Jakarta' }).where(eq(h.s.stores.id, B.storeId));
    }
    const late = await recorded({ category: 'sewa_lapak', amount: 150000, date: '2026-11-30' });
    expect(late.date).toBe('2026-11-30');
    expect((await cashFor(late.id))[0]!.date).toBe('2026-11-30');
    const future = await record({ category: 'kulakan', amount: 7001, date: '2026-12-08' });
    expect(future.statusCode).toBe(400);
    expect(future.json().error).toEqual({ code: 'tanggal_nanti', message: expect.stringMatching(/hari ini/) });
    expect(await expensesWithAmount(7001)).toEqual([]);
  });

  it('takes whole rupiah above zero and a known category only', async () => {
    for (const body of [
      { category: 'kulakan', amount: 0 }, { category: 'kulakan', amount: 1500.5 }, { category: 'kulakan', amount: '1500' },
      { category: 'jajan', amount: 1500 }, { category: 'kulakan', amount: 1500, recordedBy: B.owner.id }, {},
    ]) {
      const response = await record(body);
      expect(response.statusCode, JSON.stringify(body)).toBe(400);
      expect(response.json().error.code).toBe('input_tidak_valid');
    }
    expect(await expensesWithAmount(1500)).toEqual([]);
  });

  it('needs an Idempotency-Key', async () => {
    const response = await h.app.inject({
      method: 'POST', url: `${M(A.storeId)}/expenses`, payload: { category: 'kulakan', amount: 1501 },
      headers: { cookie: A.cookie, origin: WEB },
    });
    expect(response.statusCode).toBe(400);
    expect(await expensesWithAmount(1501)).toEqual([]);
  });
});

describe('sending again with the same Idempotency-Key', () => {
  const body = { category: 'kulakan', amount: 340000, note: 'Cabai 10 kg' };

  it('returns the first expense and pays out only once', async () => {
    const key = { 'idempotency-key': 'pengeluaran-ulang-0001' };
    const first = await record(body, A, A.cookie, key);
    const again = await record(body, A, A.cookie, key);
    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(201);
    expect(again.json()).toEqual(first.json());
    expect(await expensesWithAmount(340000)).toHaveLength(1);
    expect(await cashFor(first.json().id)).toHaveLength(1);
  });

  it('refuses a different request with a used key, and leaves the first one as it was', async () => {
    const key = { 'idempotency-key': 'pengeluaran-ulang-0002' };
    const first = (await record({ ...body, amount: 340001 }, A, A.cookie, key)).json() as Expense;
    const staff = await h.member(A.storeId, 'karyawan', { 'pengeluaran.catat': true });
    for (const [changed, cookie] of [
      [{ amount: 340002 }, A.cookie], [{ category: 'transport' }, A.cookie], [{ note: 'Cabai 1 kg' }, A.cookie],
      [{ note: undefined }, A.cookie], [{ date: '2026-12-06' }, A.cookie], [{}, staff.cookie],
    ] as const) {
      const response = await record({ ...body, amount: 340001, ...(changed as object) }, A, cookie, key);
      expect(response.statusCode, JSON.stringify(changed)).toBe(409);
      expect(response.json().error.code).toBe('kunci_dipakai');
    }
    expect(await expenseRow(first.id)).toMatchObject({ amount: 340001, category: 'kulakan', note: 'Cabai 10 kg' });
    expect(await expensesWithAmount(340002)).toEqual([]);
    expect(await cashFor(first.id)).toHaveLength(1);
  });

  it('requests sent at the same moment make one expense', async () => {
    const key = { 'idempotency-key': 'pengeluaran-ulang-0003' };
    const answers = await Promise.all(Array.from({ length: 5 }, () => record({ ...body, amount: 340003 }, A, A.cookie, key)));
    expect(answers.map((a) => a.statusCode)).toEqual(Array(5).fill(201));
    expect(new Set(answers.map((a) => a.json().id)).size).toBe(1);
    expect(await expensesWithAmount(340003)).toHaveLength(1);
    expect(await cashFor(answers[0]!.json().id)).toHaveLength(1);
  });

  it('a retry after midnight without a date still finds the first expense', async () => {
    const key = { 'idempotency-key': 'pengeluaran-ulang-0004' };
    const first = (await record({ ...body, amount: 340004 }, A, A.cookie, key)).json() as Expense;
    const again = await at('2026-12-07T17:30:00Z', () => record({ ...body, amount: 340004 }, A, A.cookie, key));
    expect(again.statusCode).toBe(201);
    expect(again.json()).toEqual(first);
    expect(await expensesWithAmount(340004)).toHaveLength(1);
  });

  it('a retry after the expense was voided does not record it again', async () => {
    const key = { 'idempotency-key': 'pengeluaran-ulang-0005' };
    const first = (await record({ ...body, amount: 340005 }, A, A.cookie, key)).json() as Expense;
    expect((await voidIt(first.id)).statusCode).toBe(200);
    const again = await record({ ...body, amount: 340005 }, A, A.cookie, key);
    expect(again.statusCode).toBe(201);
    expect(again.json()).toMatchObject({ id: first.id, voidedAt: expect.any(String) });
    expect(await expensesWithAmount(340005)).toHaveLength(1);
    expect(await cashFor(first.id)).toHaveLength(2);
  });
});

describe('who may record and list', () => {
  it('staff need pengeluaran.catat from the owner', async () => {
    const plain = await h.member(A.storeId, 'karyawan');
    const refused = await record({ category: 'kulakan', amount: 4444 }, A, plain.cookie);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('tidak_diizinkan');
    expect((await list('', A, plain.cookie)).statusCode).toBe(403);
    expect(await expensesWithAmount(4444)).toEqual([]);

    const trusted = await h.member(A.storeId, 'karyawan', { 'pengeluaran.catat': true });
    const response = await record({ category: 'kulakan', amount: 4444 }, A, trusted.cookie);
    expect(response.statusCode).toBe(201);
    const { id } = response.json() as Expense;
    expect(await expenseRow(id)).toMatchObject({ recordedBy: trusted.user.id });
    expect((await cashFor(id))[0]).toMatchObject({ recordedBy: trusted.user.id });
    const listed = await list('?limit=100', A, trusted.cookie);
    expect(listed.statusCode).toBe(200);
    expect(listed.json().items.map((e: Expense) => e.id)).toContain(id);
  });

  it('another store neither sees nor voids them', async () => {
    const mine = await recorded({ category: 'kulakan', amount: 5555 });
    const theirs = (await list('?limit=100', B)).json().items as Expense[];
    expect(theirs.map((e) => e.id)).not.toContain(mine.id);
    expect(theirs.map((e) => e.id)).not.toContain(A.expenseId);

    const viaOwnStore = await voidIt(mine.id, { reason: 'Coba-coba' }, B);
    expect(viaOwnStore.statusCode).toBe(404);
    expect(viaOwnStore.json().error.code).toBe('pengeluaran_tidak_ada');
    const viaTheirs = await h.request('POST', `${M(A.storeId)}/expenses/${mine.id}/void`, B.cookie, { reason: 'Coba-coba' });
    expect(viaTheirs.statusCode).toBe(404);
    expect(viaTheirs.json().error.code).toBe('toko_tidak_ditemukan');
    expect((await expenseRow(mine.id)).voidedAt).toBeNull();
    expect(await cashFor(mine.id)).toHaveLength(1);
  });
});

describe('listing', () => {
  let C: Awaited<ReturnType<Harness['store']>>;
  const amounts = (response: { json: () => { items: Expense[] } }) => response.json().items.map((e) => e.amount);

  beforeAll(async () => {
    C = await h.store('kas-c'); // comes with one 5000 expense dated 2026-12-07
    await recorded({ category: 'sewa_lapak', amount: 150000, date: '2026-12-01' }, C);
    await recorded({ category: 'transport', amount: 10000, date: '2026-12-05' }, C);
    await recorded({ category: 'retribusi', amount: 2000, date: '2026-12-05' }, C);
    await recorded({ category: 'kulakan', amount: 80000 }, C);
  });

  it('lists the newest first', async () => {
    const response = await list('', C);
    expect(response.statusCode).toBe(200);
    expect(amounts(response)).toEqual([80000, 5000, 2000, 10000, 150000]);
    expect(response.json().nextCursor).toBeNull();
    expect(response.json().items[0]).toEqual({
      id: expect.any(String), category: 'kulakan', amount: 80000, note: null, date: '2026-12-07', channel: 'tunai', voidedAt: null,
      createdAt: expect.any(String),
    });
  });

  it('filters by date, both ends included', async () => {
    expect(amounts(await list('?from=2026-12-05&to=2026-12-05', C))).toEqual([2000, 10000]);
    expect(amounts(await list('?from=2026-12-02', C))).toEqual([80000, 5000, 2000, 10000]);
    expect(amounts(await list('?to=2026-12-04', C))).toEqual([150000]);
    const backwards = await list('?from=2026-12-05&to=2026-12-01', C);
    expect(backwards.statusCode).toBe(400);
    expect(backwards.json().error.code).toBe('rentang_tanggal');
  });

  it('pages through', async () => {
    const first = (await list('?limit=2', C)).json();
    expect(first.items.map((e: Expense) => e.amount)).toEqual([80000, 5000]);
    const second = (await list(`?limit=2&cursor=${first.nextCursor}`, C)).json();
    expect(second.items.map((e: Expense) => e.amount)).toEqual([2000, 10000]);
    const last = (await list(`?limit=2&cursor=${second.nextCursor}`, C)).json();
    expect(last.items.map((e: Expense) => e.amount)).toEqual([150000]);
    expect(last.nextCursor).toBeNull();
    expect((await list('?limit=5', C)).json().nextCursor).toBeNull();
  });

  it('shows voided expenses with the time they were voided', async () => {
    const { items } = (await list('?to=2026-12-01', C)).json() as { items: Expense[] };
    await at('2026-12-07T06:00:00Z', () => voidIt(items[0]!.id, { reason: 'Sewa sudah dibayar bulan lalu' }, C));
    expect((await list('?to=2026-12-01', C)).json().items[0]).toMatchObject({ amount: 150000, voidedAt: '2026-12-07T06:00:00.000Z' });
  });
});

describe('voiding', () => {
  it('adds a reversing cash entry, marks the expense and writes the audit log; nothing is edited or deleted', async () => {
    const expense = await recorded({ category: 'kulakan', amount: 120000, note: 'Bawang merah' });
    const [original] = await cashFor(expense.id);
    const response = await at('2026-12-08T02:00:00Z', () => voidIt(expense.id, { reason: 'Salah ketik, harusnya 12 ribu' }));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ...expense, voidedAt: '2026-12-08T02:00:00.000Z' });

    const cash = await cashFor(expense.id);
    expect(cash).toHaveLength(2);
    expect(cash.find((c) => c.id === original!.id)).toEqual(original);
    const reversal = cash.find((c) => c.reversesId === original!.id);
    // Dated like the expense, so that day's money out comes back to what really happened.
    expect(reversal).toMatchObject({
      storeId: A.storeId, direction: 'masuk', amount: 120000, source: 'koreksi', expenseId: expense.id,
      date: '2026-12-07', recordedBy: A.owner.id, description: 'Salah ketik, harusnya 12 ribu',
    });
    expect(await expenseRow(expense.id)).toMatchObject({ voidedBy: A.owner.id, amount: 120000, note: 'Bawang merah' });

    const logs = await auditsOf(expense.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      action: 'pengeluaran.batal', category: 'keuangan', actorUserId: A.owner.id, actorRole: 'pemilik', storeId: A.storeId,
      objectType: 'pengeluaran', reason: 'Salah ketik, harusnya 12 ribu',
      detail: { amount: 120000, category: 'kulakan', date: '2026-12-07', cashEntryId: reversal!.id, reversesId: original!.id },
    });
  });

  it('works for an expense recorded before the API existed (fixture rows)', async () => {
    const response = await voidIt(B.expenseId, { reason: 'Data contoh' }, B);
    expect(response.statusCode).toBe(200);
    expect(await cashFor(B.expenseId)).toHaveLength(2);
  });

  it('a second void is refused, and the refused attempt is audited', async () => {
    const expense = await recorded({ category: 'transport', amount: 6060 });
    expect((await voidIt(expense.id)).statusCode).toBe(200);
    const again = await voidIt(expense.id, { reason: 'Tekan dua kali' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toEqual({ code: 'sudah_dibatalkan', message: expect.stringMatching(/sudah dibatalkan/) });
    expect(await cashFor(expense.id)).toHaveLength(2);
    expect(await auditsOf(expense.id)).toHaveLength(1);
    const refused = await auditsOf(expense.id, 'ditolak');
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({
      action: 'pengeluaran.batal', actorUserId: A.owner.id, reason: 'Tekan dua kali', detail: { code: 'sudah_dibatalkan' },
    });
  });

  it('two voids at the same moment reverse the money once', async () => {
    const expense = await recorded({ category: 'transport', amount: 7070 });
    const answers = await Promise.all([voidIt(expense.id), voidIt(expense.id), voidIt(expense.id)]);
    expect(answers.map((a) => a.statusCode).sort()).toEqual([200, 409, 409]);
    expect(await cashFor(expense.id)).toHaveLength(2);
    expect(await auditsOf(expense.id)).toHaveLength(1);
  });

  it('only the owner may void: staff are refused even with the grant set, and the attempt is audited', async () => {
    const expense = await recorded({ category: 'kulakan', amount: 8080 });
    const staff = await h.member(A.storeId, 'karyawan', { 'kas.koreksi': true, 'pengeluaran.catat': true });
    const response = await voidIt(expense.id, { reason: 'Mau coba' }, A, staff.cookie);
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('tidak_diizinkan');
    expect((await expenseRow(expense.id)).voidedAt).toBeNull();
    expect(await cashFor(expense.id)).toHaveLength(1);
    const refused = await db().select().from(h.s.auditLogs)
      .where(and(eq(h.s.auditLogs.actorUserId, staff.user.id), eq(h.s.auditLogs.result, 'ditolak')));
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ action: 'kas.koreksi', category: 'keuangan', storeId: A.storeId });
  });

  it('needs a reason', async () => {
    const expense = await recorded({ category: 'kulakan', amount: 9090 });
    for (const payload of [{}, { reason: '' }, { reason: '  ab ' }, { reason: 'x'.repeat(301) }]) {
      const response = await voidIt(expense.id, payload);
      expect(response.statusCode, JSON.stringify(payload)).toBe(400);
      expect(response.json().error.code).toBe('input_tidak_valid');
    }
    expect((await expenseRow(expense.id)).voidedAt).toBeNull();
  });

  it('an unknown expense is not found, and that attempt is audited too', async () => {
    const missing = crypto.randomUUID();
    const response = await voidIt(missing);
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('pengeluaran_tidak_ada');
    expect(await auditsOf(missing, 'ditolak')).toHaveLength(1);
  });

  it('is all or nothing: without its reversing entry or its audit row, the expense stays as it was', async () => {
    const expense = await recorded({ category: 'kulakan', amount: 10101 });
    await refusingInserts('kas', `new.sumber = 'koreksi' and new.jumlah = 10101`, async () => {
      expect((await voidIt(expense.id)).statusCode).toBe(500);
    });
    await refusingInserts('audit_log', `new.aksi = 'pengeluaran.batal' and new.hasil = 'berhasil'`, async () => {
      expect((await voidIt(expense.id)).statusCode).toBe(500);
    });
    expect((await expenseRow(expense.id)).voidedAt).toBeNull();
    expect(await cashFor(expense.id)).toHaveLength(1);
    expect(await auditsOf(expense.id)).toEqual([]);
    expect((await voidIt(expense.id)).statusCode).toBe(200);
  });

  it('refuses when its money out was already corrected in the cash book', async () => {
    const expense = await recorded({ category: 'kulakan', amount: 11111 });
    const [original] = await cashFor(expense.id);
    await db().insert(h.s.cashEntries).values({
      storeId: A.storeId, direction: 'masuk', amount: 11111, source: 'koreksi', reversesId: original!.id, date: '2026-12-07',
    });
    const response = await voidIt(expense.id);
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('kas_sudah_dikoreksi');
    expect((await expenseRow(expense.id)).voidedAt).toBeNull();
  });
});

describe('logging', () => {
  it('never logs phone numbers or the session cookie', async () => {
    let log = '';
    const logStream = new Writable({ write(chunk, _encoding, done) { log += chunk; done(); } });
    const logged = await buildApp({
      services: { db: h.t.app.db, otp: {} as never, now: () => h.clock.now }, allowedOrigins: [WEB], logger: true, logStream,
    });
    const headers = { cookie: A.cookie, origin: WEB, 'idempotency-key': crypto.randomUUID() };
    const created = await logged.inject({
      method: 'POST', url: `${M(A.storeId)}/expenses`, headers, payload: { category: 'kulakan', amount: 12121 },
    });
    expect(created.statusCode).toBe(201);
    await logged.inject({ method: 'GET', url: `${M(A.storeId)}/expenses`, headers });
    await logged.inject({
      method: 'POST', url: `${M(A.storeId)}/expenses/${created.json().id}/void`, headers, payload: { reason: 'Salah catat' },
    });
    await logged.close();
    expect(log).not.toBe('');
    for (const secret of [A.owner.phone, A.owner.phone.slice(3), A.cookie.split('=')[1]!]) expect(log).not.toContain(secret);
  });
});

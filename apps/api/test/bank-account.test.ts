/** W-07d stage 3a-3: the store's bank account. Owner only, the number never comes back whole, and a change is sensitive (rule 4). */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSession, hashSessionToken } from '../src/session';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}/bank-account`;
const body = { bankName: 'BCA', accountNumber: '9876543210', accountHolder: 'Sri Wahyuni' };

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('rekening-a');
  B = await h.store('rekening-b');
});
afterAll(() => h?.close());

const put = (payload: object, store = A, target = A) => h.request('PUT', M(target.storeId), store.cookie, payload);
const get = (store = A, target = A) => h.request('GET', M(target.storeId), store.cookie);
const row = async (store = A) => (await h.t.owner.db.select().from(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, store.storeId)))[0];
const audits = (store = A) => h.t.owner.db.select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.category, 'keuangan')));
const live = async (token: string) => (await h.t.owner.db.select().from(h.s.sessions).where(eq(h.s.sessions.tokenHash, hashSessionToken(token))))[0]!.revokedAt === null;

describe('GET', () => {
  it('shows the bank, the holder and only the last four digits of the number', async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ configured: true, bankName: 'BRI', accountNumberMasked: '••••7890', accountHolder: 'rekening-a' });
    expect(res.body).not.toContain('1234567890');
  });

  it('says the store has none when it has not set one', async () => {
    const C = await h.store('rekening-c');
    await h.t.owner.db.delete(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, C.storeId));
    expect((await get(C, C)).json()).toEqual({ configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null });
  });

  it('is refused to an employee, whatever was granted, and to the owner of another store', async () => {
    const staff = await h.member(A.storeId, 'karyawan', { 'produk.ubah': true, 'pengeluaran.catat': true });
    expect((await get(staff as never)).statusCode).toBe(403);
    const other = await get(B, A);
    expect(other.statusCode).toBe(404);
    expect(other.body).not.toContain('7890');
  });
});

describe('PUT', () => {
  it('saves the account, answers masked, and the whole number is never in the answer', async () => {
    const res = await put(body);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ configured: true, bankName: 'BCA', accountNumberMasked: '••••3210', accountHolder: 'Sri Wahyuni' });
    expect(res.body).not.toContain('9876543210');
    expect(await row()).toMatchObject({ bankName: 'BCA', accountNumber: '9876543210', accountHolder: 'Sri Wahyuni' });
    expect((await get()).json().accountNumberMasked).toBe('••••3210');
  });

  it('creates the account for a store that had none', async () => {
    const C = await h.store('rekening-d');
    await h.t.owner.db.delete(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, C.storeId));
    expect((await put(body, C, C)).statusCode).toBe(200);
    expect(await row(C)).toMatchObject({ accountNumber: '9876543210' });
  });

  it('leaves the gateway account id alone', async () => {
    const C = await h.store('rekening-e');
    await h.t.owner.db.update(h.s.storeBankAccounts).set({ gatewayAccountId: 'gw-1' }).where(eq(h.s.storeBankAccounts.storeId, C.storeId));
    await put(body, C, C);
    expect((await row(C))!.gatewayAccountId).toBe('gw-1');
  });

  it('keeps one row when two changes arrive together', async () => {
    const C = await h.store('rekening-f');
    const results = await Promise.all([put(body, C, C), put({ ...body, bankName: 'BNI' }, C, C)]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await h.t.owner.db.select().from(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, C.storeId))).toHaveLength(1);
  });

  it('orders two first fillings that arrive together: one is the first time, the other replaces it, and the audit says so', async () => {
    for (let round = 0; round < 5; round++) {
      const C = await h.store(`rekening-race-${round}`);
      await h.t.owner.db.delete(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, C.storeId));
      const results = await Promise.all([put({ ...body, bankName: 'BCA', accountNumber: '1111111111' }, C, C),
        put({ ...body, bankName: 'BNI', accountNumber: '2222222222' }, C, C)]);
      expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
      const entries = (await audits(C)).filter((a) => a.action === 'rekening.diubah').sort((a, b) => a.id - b.id);
      expect(entries).toHaveLength(2);
      expect(entries[0]!.detail).toMatchObject({ firstTime: true, bankBefore: null });
      // The second change replaced the first one, and the audit row says exactly what it replaced.
      expect(entries[1]!.detail).toMatchObject({
        firstTime: false, bankBefore: (entries[0]!.detail as { bankAfter: string }).bankAfter,
        lastFourBefore: (entries[0]!.detail as { lastFourAfter: string }).lastFourAfter,
      });
    }
  });

  it.each<[string, object]>([
    ['a bank not on the list', { ...body, bankName: 'Bank Rahasia' }],
    ['a short number', { ...body, accountNumber: '123' }],
    ['a number with spaces', { ...body, accountNumber: '9876 5432' }],
    ['no holder', { bankName: 'BCA', accountNumber: '9876543210' }],
    ['a field it must not take', { ...body, gatewayAccountId: 'x' }],
  ])('refuses %s and changes nothing', async (_name, payload) => {
    const before = await row();
    const res = await put(payload);
    expect(res.statusCode).toBe(400);
    expect(await row()).toEqual(before);
  });
});

describe('a change is a sensitive action (rule 4)', () => {
  it('is written to the audit log in the same go, with the last four digits and the bank, never the whole number or the holder', async () => {
    const C = await h.store('rekening-g');
    await put({ ...body, accountNumber: '5555000011', accountHolder: 'Nama Rahasia' }, C, C);
    const entry = (await audits(C)).find((a) => a.action === 'rekening.diubah')!;
    expect(entry).toMatchObject({ category: 'keuangan', result: 'berhasil', objectType: 'rekening_toko', actorUserId: C.owner.id, actorRole: 'pemilik' });
    const text = JSON.stringify(entry);
    expect(text).not.toContain('5555000011');
    expect(text).not.toContain('Nama Rahasia');
    expect(entry.detail).toMatchObject({ bankBefore: 'BRI', bankAfter: 'BCA', lastFourBefore: '7890', lastFourAfter: '0011' });
  });

  it('ends the owner\'s other sessions and keeps the one in use; sessions of other people stay', async () => {
    const C = await h.store('rekening-h');
    const second = (await createSession(h.t.app.db, C.owner.id, h.clock.now)).token;
    const third = (await createSession(h.t.app.db, C.owner.id, h.clock.now)).token;
    const staff = await h.member(C.storeId, 'karyawan');
    const staffToken = staff.cookie.split('=')[1]!;
    await put(body, C, C);
    expect(await live(second)).toBe(false);
    expect(await live(third)).toBe(false);
    expect(await live(C.cookie.split('=')[1]!)).toBe(true);
    expect(await live(staffToken)).toBe(true);
    const entry = (await audits(C)).find((a) => a.action === 'rekening.diubah')!;
    expect(entry.detail).toMatchObject({ otherSessionsEnded: 2 });
  });

  it('asks for the WhatsApp code first: without it nothing changes, nothing ends, and there is no success row', async () => {
    const C = await h.store('rekening-i');
    const unconfirmed = `__Host-bk_session=${(await createSession(h.t.app.db, C.owner.id, h.clock.now)).token}`;
    const other = (await createSession(h.t.app.db, C.owner.id, h.clock.now)).token;
    const before = await row(C);
    const res = await h.app.inject({ method: 'PUT', url: M(C.storeId), payload: body, headers: { cookie: unconfirmed, origin: WEB } });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('reauth_required');
    expect(await row(C)).toEqual(before);
    expect(await live(other)).toBe(true);
    expect((await audits(C)).filter((a) => a.action === 'rekening.diubah')).toEqual([]);
  });

  it('lets only one of two sessions of the same owner change it at once: the other was ended by the first', async () => {
    for (let round = 0; round < 3; round++) {
      const C = await h.store(`rekening-dua-sesi-${round}`);
      const second = `__Host-bk_session=${(await createSession(h.t.app.db, C.owner.id, h.clock.now)).token}`;
      const results = await Promise.all([
        h.request('PUT', M(C.storeId), C.cookie, { ...body, bankName: 'BCA' }),
        h.request('PUT', M(C.storeId), second, { ...body, bankName: 'BNI' }),
      ]);
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 401]);
      expect(results.find((r) => r.statusCode === 401)!.json().error.code).toBe('perlu_masuk');
      expect((await audits(C)).filter((a) => a.action === 'rekening.diubah')).toHaveLength(1);
    }
  });

  it('asks again once the five minutes are over', async () => {
    const C = await h.store('rekening-k');
    const token = (await createSession(h.t.app.db, C.owner.id, h.clock.now)).token;
    await h.t.owner.db.update(h.s.sessions).set({ reauthAt: new Date(h.clock.now.getTime() - 6 * 60_000) })
      .where(eq(h.s.sessions.tokenHash, hashSessionToken(token)));
    const res = await h.app.inject({ method: 'PUT', url: M(C.storeId), payload: body, headers: { cookie: `__Host-bk_session=${token}`, origin: WEB } });
    expect(res.json().error.code).toBe('reauth_required');
  });

  it('is not open to a platform admin without support access: the store is not found for them', async () => {
    const admin = await h.t.owner.db.insert(h.s.users).values({ name: 'Admin', phone: '+6281200009991', isPlatformAdmin: true }).returning();
    const cookie = `__Host-bk_session=${(await createSession(h.t.app.db, admin[0]!.id, h.clock.now)).token}`;
    const res = await h.app.inject({ method: 'GET', url: M(A.storeId), headers: { cookie, origin: WEB } });
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('7890');
  });

  it('refuses an employee and records the attempt as refused', async () => {
    const C = await h.store('rekening-j');
    const staff = await h.member(C.storeId, 'karyawan', { 'produk.ubah': true, 'pengeluaran.catat': true });
    const before = await row(C);
    const res = await h.request('PUT', M(C.storeId), staff.cookie, body);
    expect(res.statusCode).toBe(403);
    expect(await row(C)).toEqual(before);
    expect((await audits(C)).find((a) => a.action === 'rekening.ubah')).toMatchObject({ result: 'ditolak', actorRole: 'karyawan' });
  });

  it('cannot change another store\'s account', async () => {
    const before = await row(B);
    const res = await put(body, A, B);
    expect(res.statusCode).toBe(404);
    expect(await row(B)).toEqual(before);
  });
});

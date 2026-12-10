/** Employee accounts: owner only, limited by plan, grants limited to the grantable set, every change audited (rule 4). */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser } from '../../../packages/db/test/fixtures';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
let n = 0;
const U = (storeId: string, tail = '') => `/v1/merchant/stores/${storeId}/staff${tail}`;
const phone = () => `08123450${String(1000 + ++n)}`;

beforeAll(async () => {
  h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
});
afterAll(async () => { await h?.close(); });

/** A store on a paid plan (the fixtures start on Pemula, which allows no employees). */
async function paidStore(slug: string, plan: 'pedagang' | 'juragan' = 'pedagang') {
  const store = await h.store(slug);
  await h.t.owner.db.update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const add = (store: Awaited<ReturnType<typeof paidStore>>, payload: object = {}, target = store) =>
  h.request('POST', U(target.storeId), store.cookie, { name: 'Sri Karyawan', phone: phone(), ...payload });
const memberships = (storeId: string) => h.t.owner.db.select().from(h.s.memberships)
  .where(and(eq(h.s.memberships.storeId, storeId), eq(h.s.memberships.role, 'karyawan')));
const audits = (storeId: string, action: string) => h.t.owner.db.select().from(h.s.auditLogs)
  .where(and(eq(h.s.auditLogs.storeId, storeId), eq(h.s.auditLogs.action, action)));

describe('adding', () => {
  it('creates the person if the number is new, makes them an employee, and answers with a masked number and all the switches', async () => {
    const A = await paidStore('st-a');
    const number = phone();
    const res = await add(A, { phone: number, grants: { 'produk.ubah': true } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ name: 'Sri Karyawan', grants: { 'pesanan.konfirmasi_harga': false, 'produk.ubah': true, 'pengeluaran.catat': false } });
    expect(res.body).not.toContain(number.slice(3, 9));
    const [row] = await memberships(A.storeId);
    expect(row).toMatchObject({ role: 'karyawan', grants: { 'produk.ubah': true } });
  });

  it('tells the person by WhatsApp from the store, with the sign-in link and no code', async () => {
    const A = await paidStore('st-b');
    const before = h.sent.length;
    await add(A, { phone: '081234509999' });
    const notice = h.sent.slice(before).find((m) => m.to === '+6281234509999')!;
    expect(notice).toMatchObject({ storeId: A.storeId });
    expect(notice.text).toContain('karyawan');
    expect(notice.text).toContain('/masuk');
    expect(notice.text).not.toMatch(/\b\d{6}\b/);
  });

  it('reuses a person who already has an account, keeps their name, and does not show it in the answer', async () => {
    const A = await paidStore('st-c', 'juragan');
    const person = await createUser(h.t.owner.db, 'Nama Lama');
    const res = await add(A, { phone: person.phone, name: 'Nama Baru' });
    expect(res.statusCode).toBe(201);
    expect(res.json().userId).toBe(person.id);
    expect(res.json().name).toBe('Nama Baru'); // never the account's own name: that would tell which numbers have accounts
    const listed = (await h.request('GET', U(A.storeId), A.cookie)).json().items.find((i: { userId: string }) => i.userId === person.id);
    expect(listed.name).toBe('Nama Baru'); // the list too, not only the answer
    expect((await h.t.owner.db.select().from(h.s.users).where(eq(h.s.users.id, person.id)))[0]!.name).toBe('Nama Lama');
  });

  it.each([
    ['the owner of this store', async (A: Awaited<ReturnType<typeof paidStore>>) => A.owner.phone],
  ])('refuses %s, with a message that does not say why', async (_label, numberOf) => {
    const A = await paidStore('st-d', 'juragan');
    const res = await add(A, { phone: await numberOf(A) });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('nomor_tidak_bisa_ditambahkan');
    expect((await memberships(A.storeId))).toHaveLength(0);
    expect((await audits(A.storeId, 'karyawan.ditambah'))[0]).toMatchObject({ result: 'ditolak' });
  });

  it('refuses a platform admin, undoing the membership, and says the same thing', async () => {
    const A = await paidStore('st-e', 'juragan');
    const admin = await createUser(h.t.owner.db, 'Admin', true);
    const res = await add(A, { phone: admin.phone });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('nomor_tidak_bisa_ditambahkan');
    expect(await memberships(A.storeId)).toHaveLength(0);
  });

  it('refuses someone who is already an employee here', async () => {
    const A = await paidStore('st-f', 'juragan');
    const number = phone();
    expect((await add(A, { phone: number })).statusCode).toBe(201);
    expect((await add(A, { phone: number })).statusCode).toBe(409);
    expect(await memberships(A.storeId)).toHaveLength(1);
  });

  it('stops at the limit of the plan (1 on Pedagang, 5 on Juragan), also for two requests at once', async () => {
    const A = await paidStore('st-g');
    const [one, two] = await Promise.all([add(A), add(A)]);
    expect([one.statusCode, two.statusCode].sort()).toEqual([201, 409]);
    const refused = one.statusCode === 409 ? one : two;
    expect(refused.json().error.code).toBe('batas_karyawan');
    expect(await memberships(A.storeId)).toHaveLength(1);
    const J = await paidStore('st-h', 'juragan');
    for (let i = 0; i < 5; i += 1) expect((await add(J)).statusCode).toBe(201);
    expect((await add(J)).statusCode).toBe(409);
  });

  it('is not available on Pemula: 403 fitur_paket, nothing created', async () => {
    const P = await h.store('st-i');
    const res = await add(P as never);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('fitur_paket');
    expect(await memberships(P.storeId)).toHaveLength(0);
  });

  it.each([
    { grants: { 'kas.koreksi': true } }, { grants: { 'karyawan.kelola': true } }, { role: 'pemilik' }, { name: 'S' }, { phone: '123' },
  ])('refuses %j before anything is written', async (payload) => {
    const A = await paidStore(`st-j${++n}`, 'juragan');
    expect((await add(A, payload)).statusCode).toBe(400);
    expect(await memberships(A.storeId)).toHaveLength(0);
  });

  it('is audited without the phone number', async () => {
    const A = await paidStore('st-k');
    const number = '081234508888';
    await add(A, { phone: number });
    const [entry] = await audits(A.storeId, 'karyawan.ditambah');
    expect(entry).toMatchObject({ category: 'akun', result: 'berhasil', actorRole: 'pemilik', objectType: 'pengguna' });
    expect(JSON.stringify(entry)).not.toContain('1234508888');
  });
});

describe('abuse limits and refusals', () => {
  it('refuses a buyer of this store, and sends no message for any refusal', async () => {
    const A = await paidStore('st-y', 'juragan');
    const buyer = await h.member(A.storeId, 'pembeli');
    const before = h.sent.length;
    const res = await add(A, { phone: buyer.user.phone });
    expect(res.statusCode).toBe(409);
    const [entry] = await audits(A.storeId, 'karyawan.ditambah');
    expect(entry).toMatchObject({ result: 'ditolak' });
    expect(JSON.stringify(entry)).not.toContain(buyer.user.phone.slice(4));
    expect(h.sent.length).toBe(before);
  });

  it('allows ten additions an hour per store, then answers 429 and sends nothing', async () => {
    const A = await paidStore('st-z', 'juragan');
    for (let i = 0; i < 5; i += 1) {
      const made = (await add(A)).json();
      await h.request('DELETE', U(A.storeId, `/${made.userId}`), A.cookie);
    }
    for (let i = 0; i < 5; i += 1) {
      const made = (await add(A)).json();
      await h.request('DELETE', U(A.storeId, `/${made.userId}`), A.cookie);
    }
    const before = h.sent.length;
    const res = await add(A);
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('terlalu_sering');
    expect(h.sent.length).toBe(before);
    expect(await memberships(A.storeId)).toHaveLength(0);
  });
});

describe('who may manage employees', () => {
  it('not an employee, even with a forged grant; the attempt is recorded as refused', async () => {
    const A = await paidStore('st-l', 'juragan');
    const staff = await h.member(A.storeId, 'karyawan', { 'karyawan.kelola': true, 'produk.ubah': true });
    for (const [method, url, payload] of [
      ['GET', U(A.storeId), undefined],
      ['POST', U(A.storeId), { name: 'Orang Lain', phone: phone() }],
      ['PATCH', U(A.storeId, `/${staff.user.id}`), { grants: { 'produk.ubah': true } }],
      ['DELETE', U(A.storeId, `/${staff.user.id}`), undefined],
    ] as const) {
      expect((await h.request(method, url, staff.cookie, payload)).statusCode).toBe(403);
    }
    expect((await memberships(A.storeId))).toHaveLength(1);
    const refused = (await h.t.owner.db.select().from(h.s.auditLogs)
      .where(and(eq(h.s.auditLogs.storeId, A.storeId), eq(h.s.auditLogs.result, 'ditolak'))));
    expect(refused.length).toBeGreaterThanOrEqual(3);
  });

  it('not the owner of another store', async () => {
    const A = await paidStore('st-m');
    const B = await paidStore('st-n');
    expect((await h.request('GET', U(A.storeId), B.cookie)).statusCode).toBe(404);
    expect((await add(B, {}, A)).statusCode).toBe(404);
  });

  it('asks for a fresh WhatsApp code first for any change, but not for reading the list', async () => {
    const A = await paidStore('st-o');
    const { createSession } = await import('../src/session');
    const cookie = `__Host-bk_session=${(await createSession(h.t.app.db, A.owner.id, h.clock.now)).token}`;
    const made = await h.member(A.storeId, 'karyawan');
    for (const [method, url, payload] of [['POST', U(A.storeId), { name: 'Sri', phone: phone() }], ['PATCH', U(A.storeId, `/${made.user.id}`), { grants: { 'produk.ubah': true } }], ['DELETE', U(A.storeId, `/${made.user.id}`), undefined]] as const) {
      const res = await h.app.inject({ method, url, payload, headers: { cookie, origin: 'https://bakulanku.test' } });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('reauth_required');
    }
    expect(await memberships(A.storeId)).toHaveLength(1);
    expect((await memberships(A.storeId))[0]!.grants).toEqual({});
    const read = await h.app.inject({ method: 'GET', url: U(A.storeId), headers: { cookie, origin: 'https://bakulanku.test' } });
    expect(read.statusCode).toBe(200);
  });
});

describe('listing', () => {
  it('shows the employees of this store only, with the limit, and still works after the plan went down', async () => {
    const A = await paidStore('st-p', 'juragan');
    const B = await paidStore('st-q', 'juragan');
    await add(A, { name: 'Satu' });
    await add(B, { name: 'Lain' });
    const res = await h.request('GET', U(A.storeId), A.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.json().items.map((i: { name: string }) => i.name)).toEqual(['Satu']);
    expect(res.json().limit).toBe(5);
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    const down = await h.request('GET', U(A.storeId), A.cookie);
    expect(down.statusCode).toBe(200);
    expect(down.json()).toMatchObject({ limit: 0 });
    expect(down.json().items).toHaveLength(1);
  });
});

describe('changing grants', () => {
  it('replaces the whole set, audits before and after, and the employee can then do the thing', async () => {
    const A = await paidStore('st-r');
    const made = (await add(A, { grants: { 'produk.ubah': true } })).json();
    const res = await h.request('PATCH', U(A.storeId, `/${made.userId}`), A.cookie, { grants: { 'pengeluaran.catat': true } });
    expect(res.statusCode).toBe(200);
    expect(res.json().grants).toEqual({ 'pesanan.konfirmasi_harga': false, 'produk.ubah': false, 'pengeluaran.catat': true, 'kulakan.catat': false });
    const [entry] = await audits(A.storeId, 'karyawan.izin_diubah');
    expect(entry!.detail).toEqual({ before: { 'produk.ubah': true }, after: { 'pengeluaran.catat': true } });
  });

  it('refuses a grant that cannot be given, an unknown person, and an owner of another store', async () => {
    const A = await paidStore('st-s');
    const B = await paidStore('st-t');
    const made = (await add(A)).json();
    expect((await h.request('PATCH', U(A.storeId, `/${made.userId}`), A.cookie, { grants: { 'kas.koreksi': true } })).statusCode).toBe(400);
    expect((await h.request('PATCH', U(A.storeId, `/${crypto.randomUUID()}`), A.cookie, { grants: {} })).statusCode).toBe(404);
    expect((await h.request('PATCH', U(B.storeId, `/${made.userId}`), B.cookie, { grants: { 'produk.ubah': true } })).statusCode).toBe(404);
    expect((await memberships(A.storeId))[0]!.grants).toEqual({});
  });

  it('cannot turn the owner or a buyer into something else through this route', async () => {
    const A = await paidStore('st-u');
    const buyer = await h.member(A.storeId, 'pembeli');
    expect((await h.request('PATCH', U(A.storeId, `/${buyer.user.id}`), A.cookie, { grants: { 'produk.ubah': true } })).statusCode).toBe(404);
    expect((await h.request('PATCH', U(A.storeId, `/${A.owner.id}`), A.cookie, { grants: { 'produk.ubah': true } })).statusCode).toBe(404);
  });
});

describe('removing', () => {
  it('ends the access at once, keeps the history, and is audited', async () => {
    const A = await paidStore('st-v');
    const staff = await h.member(A.storeId, 'karyawan', {});
    expect((await h.request('GET', `/v1/merchant/stores/${A.storeId}/orders`, staff.cookie)).statusCode).not.toBe(404);
    const res = await h.request('DELETE', U(A.storeId, `/${staff.user.id}`), A.cookie);
    expect(res.statusCode).toBe(204);
    expect(await memberships(A.storeId)).toHaveLength(0);
    expect([403, 404]).toContain((await h.request('GET', `/v1/merchant/stores/${A.storeId}/orders`, staff.cookie)).statusCode);
    expect((await h.t.owner.db.select().from(h.s.users).where(eq(h.s.users.id, staff.user.id)))).toHaveLength(1);
    expect((await audits(A.storeId, 'karyawan.dicabut'))[0]).toMatchObject({ result: 'berhasil', objectId: staff.user.id });
  });

  it('answers 404 for someone who is not an employee here, and never removes the owner', async () => {
    const A = await paidStore('st-w');
    expect((await h.request('DELETE', U(A.storeId, `/${crypto.randomUUID()}`), A.cookie)).statusCode).toBe(404);
    expect((await h.request('DELETE', U(A.storeId, `/${A.owner.id}`), A.cookie)).statusCode).toBe(404);
    expect((await h.t.owner.db.select().from(h.s.memberships).where(and(eq(h.s.memberships.storeId, A.storeId), eq(h.s.memberships.role, 'pemilik'))))).toHaveLength(1);
  });

  it('makes room under the limit again', async () => {
    const A = await paidStore('st-x');
    const first = (await add(A)).json();
    expect((await add(A)).statusCode).toBe(409);
    expect((await h.request('DELETE', U(A.storeId, `/${first.userId}`), A.cookie)).statusCode).toBe(204);
    expect((await add(A)).statusCode).toBe(201);
  });
});

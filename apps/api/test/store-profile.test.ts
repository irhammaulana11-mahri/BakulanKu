/** The profile of a stall (name, market, stall, category, point on the map) and of the signed-in person: who may change it, what is written down. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: Awaited<ReturnType<Harness['store']>>;
const url = (storeId: string) => `/v1/merchant/stores/${storeId}/profile`;
const read = (cookie = A.cookie, storeId = A.storeId) => h.request('GET', url(storeId), cookie);
const change = (body: object, cookie = A.cookie, storeId = A.storeId) => h.request('PATCH', url(storeId), cookie, body);
const audits = (storeId: string) => h.t.owner.db.select().from(h.s.auditLogs)
  .where(and(eq(h.s.auditLogs.storeId, storeId), eq(h.s.auditLogs.action, 'toko.profil_diubah'))).orderBy(h.s.auditLogs.id);

beforeAll(async () => {
  h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  A = await h.store('profil-satu');
  B = await h.store('profil-dua');
}, 60_000);
afterAll(() => h?.close());

describe('the profile of a stall', () => {
  it('is read with its market, stall, category and point, and the owner’s number only as the stall’s own', async () => {
    const res = await read();
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ id: A.storeId, slug: 'profil-satu', name: 'profil-satu', marketName: 'Pasar', latitude: null, longitude: null });
  });

  it('changes what is sent, writes old and new to the audit log in the same go, and nothing else', async () => {
    const res = await change({ stall: 'C-9', goodsCategory: 'sayur_buah', latitude: -7.4297, longitude: 109.2475 });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ stall: 'C-9', goodsCategory: 'sayur_buah', latitude: -7.4297, longitude: 109.2475 });
    const [entry] = await audits(A.storeId);
    expect(entry).toMatchObject({ actorUserId: A.owner.id, category: 'pengaturan', result: 'berhasil', objectType: 'toko', objectId: A.storeId });
    const changes = (entry!.detail as { changes: Record<string, { from: unknown; to: unknown }> }).changes;
    expect(changes.stall!.to).toBe('C-9');
    expect(changes.point).toEqual({ from: null, to: [-7.4297, 109.2475] });
    expect(JSON.stringify(entry!.detail)).not.toMatch(/\+62|08\d{8}/);
    expect((await read(B.cookie, B.storeId)).json()).toMatchObject({ stall: expect.not.stringContaining('C-9'), latitude: null });
  });

  it('lets the owner change the kind of goods to a newer kind, and audits old and new', async () => {
    const res = await change({ goodsCategory: 'pakaian_kain' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ goodsCategory: 'pakaian_kain' });
    const entry = (await audits(A.storeId)).at(-1);
    expect((entry!.detail as { changes: Record<string, unknown> }).changes.goodsCategory).toEqual({ from: expect.any(String), to: 'pakaian_kain' });
  });

  it('writes nothing when nothing changed, and an empty change answers with the profile', async () => {
    const before = (await audits(A.storeId)).length;
    expect((await change({ stall: 'C-9' })).statusCode).toBe(200);
    expect((await change({})).statusCode).toBe(200);
    expect((await audits(A.storeId)).length).toBe(before);
  });

  it('clears the point with both numbers null, and refuses one number alone', async () => {
    expect((await change({ latitude: null, longitude: null })).json()).toMatchObject({ latitude: null, longitude: null });
    expect((await change({ latitude: -7.4 })).statusCode).toBe(400);
    expect((await change({ latitude: 95, longitude: 109 })).statusCode).toBe(400);
    expect((await change({ phone: '+6281200000000' })).statusCode).toBe(400);
  });

  it('moves to a market that exists, and refuses one that does not, with the refusal written down', async () => {
    const [market] = await h.t.owner.db.insert(h.s.markets).values({ name: 'Pasar Baru Profil', city: 'Kota' }).returning();
    const moved = await change({ marketId: market!.id });
    expect(moved.json()).toMatchObject({ marketId: market!.id, marketName: 'Pasar Baru Profil' });
    const before = (await audits(A.storeId)).length;
    const refused = await change({ marketId: crypto.randomUUID() });
    expect([refused.statusCode, refused.json().error.code]).toEqual([404, 'pasar_tidak_ada']);
    const after = await audits(A.storeId);
    expect(after.length).toBe(before + 1);
    expect(after.at(-1)).toMatchObject({ result: 'ditolak' });
  });

  it('keeps a stall name to one stall, whatever the case or the spaces, and writes the refusal down', async () => {
    const before = (await audits(A.storeId)).length;
    for (const name of ['profil-dua', '  PROFIL-DUA ', 'Profil-Dua']) {
      const res = await change({ name });
      expect([res.statusCode, res.json().error.code], name).toEqual([409, 'nama_toko_dipakai']);
    }
    expect((await read()).json().name).toBe('profil-satu');
    const after = await audits(A.storeId);
    expect(after.length).toBe(before + 3);
    expect(after.slice(-3).every((e) => e.result === 'ditolak')).toBe(true);
  });

  it('lets a stall keep its own name in another spelling, and rename to a free one, and the name is then taken', async () => {
    expect((await change({ name: 'PROFIL-SATU' })).statusCode).toBe(200);
    const renamed = await change({ name: 'Sayur Bu Profil' });
    expect(renamed.json().name).toBe('Sayur Bu Profil');
    const [entry] = (await audits(A.storeId)).slice(-1);
    expect((entry!.detail as { changes: { name: { from: string; to: string } } }).changes.name).toEqual({ from: 'PROFIL-SATU', to: 'Sayur Bu Profil' });
    const taken = await change({ name: 'sayur  bu profil' }, B.cookie, B.storeId);
    expect([taken.statusCode, taken.json().error.code]).toEqual([409, 'nama_toko_dipakai']);
  });

  it('is for the owner only and keeps stores apart', async () => {
    const plain = await h.member(A.storeId, 'karyawan', {});
    expect((await read(plain.cookie)).statusCode).toBe(403);
    expect((await change({ stall: 'Z-1' }, plain.cookie)).statusCode).toBe(403);
    // Only the owner has it: it cannot be switched on for an employee, so a stored grant changes nothing.
    const forced = await h.member(A.storeId, 'karyawan', { 'toko.pengaturan': true });
    expect((await read(forced.cookie)).statusCode).toBe(403);
    expect((await change({ stall: 'Z-1' }, forced.cookie)).statusCode).toBe(403);
    expect((await read(A.cookie, B.storeId)).statusCode).toBe(404);
    expect((await change({ stall: 'Z-1' }, A.cookie, B.storeId)).statusCode).toBe(404);
  });

  it('shows the point on the public search once the stall is vouched for, and never the owner’s number', async () => {
    await change({ latitude: -7.43, longitude: 109.25 });
    const found = (await h.app.inject({ method: 'GET', url: '/v1/search/stores?q=Sayur Bu Profil' })).json();
    const item = (found.items as { name: string; latitude: number | null; longitude: number | null }[]).find((i) => i.name === 'Sayur Bu Profil');
    expect(item).toMatchObject({ latitude: -7.43, longitude: 109.25 });
    expect(JSON.stringify(found)).not.toMatch(/\+62|08\d{8}/);
  });

  it('refuses to turn delivery on without a map point', async () => {
    await change({ latitude: null, longitude: null });
    const res = await change({ delivery: { enabled: true, radiusKm: 3, fee: 0 } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('lokasi_toko_belum_diisi');
  });

  it('refuses to turn delivery on without QRIS/rekening', async () => {
    await h.t.owner.db.update(h.s.stores).set({ latitude: '-7.250000', longitude: '112.750000' }).where(eq(h.s.stores.id, A.storeId));
    await h.t.owner.db.delete(h.s.storeQris).where(eq(h.s.storeQris.storeId, A.storeId));
    await h.t.owner.db.delete(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, A.storeId));
    const res = await change({ delivery: { enabled: true, radiusKm: 3, fee: 0 } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('bayar_di_muka_belum_diatur');
  });

  it('tells a new store that already set up its QRIS that it is waiting for its first finished order, not to set up QRIS', async () => {
    const fresh = await h.store('profil-baru', { vouched: false });
    await h.t.owner.db.update(h.s.stores).set({ latitude: '-7.250000', longitude: '112.750000' }).where(eq(h.s.stores.id, fresh.storeId));
    // The sample store already has its QRIS and account filled in.
    expect(await h.t.owner.db.select().from(h.s.storeQris).where(eq(h.s.storeQris.storeId, fresh.storeId))).toHaveLength(1);
    const res = await change({ delivery: { enabled: true, radiusKm: 3, fee: 0 } }, fresh.cookie, fresh.storeId);
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().error.code).toBe('kirim_tunggu_pesanan_selesai');
    expect(res.json().error.message).toBe('Pengiriman bisa dinyalakan setelah ada satu pesanan online yang selesai di toko Anda.');
    // Without QRIS or an account it is told to set one up first, the one thing it can do now.
    await h.t.owner.db.delete(h.s.storeQris).where(eq(h.s.storeQris.storeId, fresh.storeId));
    await h.t.owner.db.delete(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, fresh.storeId));
    const bare = await change({ delivery: { enabled: true, radiusKm: 3, fee: 0 } }, fresh.cookie, fresh.storeId);
    expect(bare.json().error.code).toBe('bayar_di_muka_belum_diatur');
  });

  it('turns delivery on once location and prepayment are ready, and reads it back', async () => {
    await h.t.owner.db.insert(h.s.storeQris).values({ storeId: A.storeId, payload: '0'.repeat(60), merchantName: 'profil-satu', updatedBy: A.owner.id });
    await h.t.owner.db.update(h.s.stores).set({ latitude: '-7.250000', longitude: '112.750000' }).where(eq(h.s.stores.id, A.storeId));
    const res = await change({ delivery: { enabled: true, radiusKm: 3, fee: 2000 } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().delivery).toEqual({ enabled: true, radiusKm: 3, fee: 2000 });
  });

  it('turning delivery off needs no location or prepayment', async () => {
    const res = await change({ delivery: { enabled: false, radiusKm: null, fee: 0 } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().delivery).toEqual({ enabled: false, radiusKm: null, fee: 0 });
  });

  it('refuses to clear the map point while delivery is already on', async () => {
    await h.t.owner.db.update(h.s.stores)
      .set({ latitude: '-7.250000', longitude: '112.750000', deliveryEnabled: true, deliveryRadiusKm: '3.00' })
      .where(eq(h.s.stores.id, A.storeId));
    const res = await change({ latitude: null, longitude: null });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('nonaktifkan_kirim_dulu');
  });
});

describe('POST .../reactivate', () => {
  const reactivateUrl = (storeId: string) => `/v1/merchant/stores/${storeId}/reactivate`;
  const reactivate = (cookie = A.cookie, storeId = A.storeId) => h.request('POST', reactivateUrl(storeId), cookie);
  const setDeactivated = (storeId: string, deactivatedBy: 'sistem' | 'admin_platform') => h.t.owner.db.update(h.s.stores)
    .set({ status: 'nonaktif', deactivatedBy, deactivationReason: 'Alasan uji' }).where(eq(h.s.stores.id, storeId));

  it('reactivates a store the system turned off, and clears the reason', async () => {
    await setDeactivated(A.storeId, 'sistem');
    const res = await reactivate();
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ status: 'aktif', deactivatedBy: null, deactivationReason: null });
  });

  it('refuses to reactivate a store an admin turned off, and a store that is not off at all', async () => {
    await setDeactivated(A.storeId, 'admin_platform');
    const admin = await reactivate();
    expect(admin.statusCode).toBe(409);
    expect((await read()).json()).toMatchObject({ status: 'nonaktif', deactivatedBy: 'admin_platform' });
    await h.t.owner.db.update(h.s.stores).set({ status: 'aktif', deactivatedBy: null, deactivationReason: null }).where(eq(h.s.stores.id, A.storeId));
    expect((await reactivate()).statusCode).toBe(409);
  });

  it('is for the owner only and keeps stores apart', async () => {
    await setDeactivated(B.storeId, 'sistem');
    const plain = await h.member(B.storeId, 'karyawan', { 'toko.pengaturan': true });
    expect((await reactivate(plain.cookie, B.storeId)).statusCode).toBe(403);
    expect((await reactivate(A.cookie, B.storeId)).statusCode).toBe(404);
    expect((await reactivate(B.cookie, B.storeId)).statusCode).toBe(200);
  });
});

describe('PATCH /v1/me', () => {
  const rename = (body: object, cookie = A.cookie) => h.request('PATCH', '/v1/me', cookie, body);

  it('renames the person signed in, and only that person', async () => {
    const res = await rename({ name: 'Bu Profil Baru' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ id: A.owner.id, name: 'Bu Profil Baru' });
    const [other] = await h.t.owner.db.select({ name: h.s.users.name }).from(h.s.users).where(eq(h.s.users.id, B.owner.id));
    expect(other!.name).not.toBe('Bu Profil Baru');
  });

  it('cannot change the number, the role or anything but the name', async () => {
    for (const body of [{ name: 'X Y', phone: '+6281200000001' }, { name: 'X Y', isPlatformAdmin: true }, {}, { name: '' }]) {
      expect((await rename(body)).statusCode, JSON.stringify(body)).toBe(400);
    }
    const [me] = await h.t.owner.db.select().from(h.s.users).where(eq(h.s.users.id, A.owner.id));
    expect(me!.isPlatformAdmin).toBe(false);
  });

  it('needs a session', async () => {
    const res = await h.app.inject({ method: 'PATCH', url: '/v1/me', payload: { name: 'Orang Lain' }, headers: { origin: 'https://bakulanku.test', 'idempotency-key': crypto.randomUUID() } });
    expect([401, 403]).toContain(res.statusCode);
  });
});

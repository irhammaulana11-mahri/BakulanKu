/** Feature 7, option A: the merchant's own static QRIS. Owner only, sensitive, audited, and buyers see it only on their own settled order. */
import { crc16 } from '@bakulanku/shared';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSession, hashSessionToken } from '../src/session';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}/qris`;
const tlv = (tag: string, value: string) => `${tag}${String(value.length).padStart(2, '0')}${value}`;
const qris = (opts: { name?: string; initiation?: string; amount?: string } = {}) => {
  const body = tlv('00', '01') + tlv('01', opts.initiation ?? '11')
    + tlv('26', tlv('00', 'ID.CO.QRIS.WWW') + tlv('01', 'ID1234567890') + tlv('02', '93600000000000000000'))
    + tlv('52', '5411') + tlv('53', '360') + (opts.amount ? tlv('54', opts.amount) : '') + tlv('58', 'ID')
    + tlv('59', opts.name ?? 'WARUNG BU SRI') + tlv('60', 'BANDUNG') + '6304';
  return body + crc16(body);
};
const put = (payload: string, store = A) => h.request('PUT', M(store.storeId), store.cookie, { payload });
const audits = (store = A) => h.t.owner.db.select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.category, 'keuangan')));

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('qris-a');
  B = await h.store('qris-b');
  // The fixture gives every store a placeholder row; these tests start from a store without one.
  await h.t.owner.db.delete(h.s.storeQris);
});
afterAll(() => h?.close());

describe('owner', () => {
  it('says there is none, then saves a static QRIS, reads the name from it and audits without the code', async () => {
    expect((await h.request('GET', M(A.storeId), A.cookie)).json()).toEqual({ configured: false, merchantName: null, payload: null, updatedAt: null });
    const res = await put(qris());
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ configured: true, merchantName: 'WARUNG BU SRI', payload: qris() });
    const rows = (await audits()).filter((a) => a.action === 'qris.diubah');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0]!.detail)).not.toContain('000201');
    expect(rows[0]!.detail).toMatchObject({ firstTime: true, nameAfter: 'WARUNG BU SRI' });
  });

  it('refuses a dynamic one, one with an amount, a broken checksum and plain text, and keeps the old one', async () => {
    for (const payload of [qris({ initiation: '12' }), qris({ amount: '15000' }), `${qris().slice(0, -1)}0`, 'bukan qris']) {
      const res = await put(payload);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('qris_tidak_valid');
    }
    expect((await h.request('GET', M(A.storeId), A.cookie)).json().payload).toBe(qris());
  });

  it('replaces it, and removing it is audited', async () => {
    expect((await put(qris({ name: 'TOKO BARU' }))).json().merchantName).toBe('TOKO BARU');
    expect((await h.request('DELETE', M(A.storeId), A.cookie)).statusCode).toBe(204);
    expect((await h.request('GET', M(A.storeId), A.cookie)).json().configured).toBe(false);
    const actions = (await audits()).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['qris.diubah', 'qris.dihapus']));
  });
});

describe('details', () => {
  it('removing when there is nothing is fine and leaves no audit row', async () => {
    const C = await h.store('qris-e');
    await h.t.owner.db.delete(h.s.storeQris).where(eq(h.s.storeQris.storeId, C.storeId));
    expect((await h.request('DELETE', M(C.storeId), C.cookie)).statusCode).toBe(204);
    expect((await audits(C)).filter((a) => a.action === 'qris.dihapus')).toHaveLength(0);
  });
  it('refuses a payload that only says QRIS in its name', async () => {
    const body = tlv('00', '01') + tlv('01', '11') + tlv('53', '360') + tlv('58', 'ID') + tlv('59', 'QRIS CO.ID') + tlv('60', 'BANDUNG') + '6304';
    expect((await put(body + crc16(body))).statusCode).toBe(400);
  });
});

describe('removing it while buyers still depend on it', () => {
  async function storeWithQris(slug: string) {
    const C = await h.store(slug);
    await h.t.owner.db.delete(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, C.storeId));
    expect((await put(qris({ name: slug.toUpperCase() }), C)).statusCode).toBe(200);
    return C;
  }
  const still = async (C: typeof A) => (await h.request('GET', M(C.storeId), C.cookie)).json().configured;

  it('is refused and audited while delivery is on and there is no bank account to take its place, and allowed once delivery is off', async () => {
    const C = await storeWithQris('qris-kirim');
    await h.t.owner.db.update(h.s.stores).set({ deliveryEnabled: true, deliveryRadiusKm: '1.00', deliveryFee: 2000, latitude: '-7.25', longitude: '112.75' }).where(eq(h.s.stores.id, C.storeId));
    const refused = await h.request('DELETE', M(C.storeId), C.cookie);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json().error.code).toBe('pengiriman_butuh_bayar_di_muka');
    expect(await still(C)).toBe(true);
    expect((await audits(C)).some((a) => a.action === 'qris.hapus_ditolak' && a.result === 'ditolak')).toBe(true);
    await h.t.owner.db.update(h.s.stores).set({ deliveryEnabled: false }).where(eq(h.s.stores.id, C.storeId));
    expect((await h.request('DELETE', M(C.storeId), C.cookie)).statusCode).toBe(204);
    expect(await still(C)).toBe(false);
  });

  it('is refused while a prepaid order is unfinished, and allowed once it is settled', async () => {
    const C = await storeWithQris('qris-bayar');
    const [open] = await h.t.owner.db.insert(h.s.orders).values({
      storeId: C.storeId, buyerName: 'Rina', buyerPhone: '+6281290000077', source: 'web', paymentMethod: 'qris', status: 'menunggu_bayar',
      estimatedTotal: 10_000, finalTotal: 10_000, trackingTokenHash: crypto.randomUUID(),
    }).returning();
    const refused = await h.request('DELETE', M(C.storeId), C.cookie);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json().error.code).toBe('masih_ada_bayar_di_muka');
    expect(await still(C)).toBe(true);
    await h.t.owner.db.update(h.s.orders).set({ status: 'dibatalkan' }).where(eq(h.s.orders.id, open!.id));
    expect((await h.request('DELETE', M(C.storeId), C.cookie)).statusCode).toBe(204);
  });
});

describe('who may', () => {
  it('refuses an employee and audits the attempt, and keeps stores apart', async () => {
    const staff = await h.member(B.storeId, 'karyawan', { 'toko.pengaturan': true });
    for (const method of ['GET', 'PUT', 'DELETE'] as const) {
      const res = await h.request(method, M(B.storeId), staff.cookie, method === 'PUT' ? { payload: qris() } : undefined);
      expect(res.statusCode).toBe(403);
    }
    expect((await audits(B)).some((a) => a.result === 'ditolak' && a.actorRole === 'karyawan')).toBe(true);
    expect((await h.request('GET', M(B.storeId), A.cookie)).statusCode).toBe(404);
  });

  it('is a sensitive action: without fresh re-authentication it is refused', async () => {
    const unconfirmed = `__Host-bk_session=${(await createSession(h.t.app.db, A.owner.id, h.clock.now)).token}`;
    const res = await h.app.inject({ method: 'PUT', url: M(A.storeId), payload: { payload: qris({ name: 'PENGGANTI' }) }, headers: { cookie: unconfirmed, origin: WEB } });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('reauth_required');
    expect((await h.request('GET', M(A.storeId), A.cookie)).json().merchantName).not.toBe('PENGGANTI');
  });
});

describe('buyer', () => {
  it('sees the store QRIS on a settled order of their own, and not before the price is settled or on another store', async () => {
    const C = await h.store('qris-c');
    const D = await h.store('qris-d');
    await h.t.owner.db.delete(h.s.storeQris);
    await put(qris({ name: 'TOKO C' }), C);
    const place = async (store: typeof A, status: string) => {
      const [made] = await h.t.owner.db.insert(h.s.orders).values({
        storeId: store.storeId, buyerName: 'Rina', buyerPhone: '+6281290000001', source: 'web', paymentMethod: 'bayar_saat_ambil', status: status as never,
        estimatedTotal: 10000, finalTotal: status === 'baru' ? null : 10000, trackingTokenHash: hashSessionToken(`tok-${store.storeId}-${status}`), pickupCode: '1234',
      }).returning();
      return { id: made!.id, token: `tok-${store.storeId}-${status}` };
    };
    const view = async (o: { id: string; token: string }) => (await h.app.inject({ method: 'GET', url: `/v1/orders/${o.id}`, headers: { 'x-order-token': o.token } })).json();
    for (const status of ['bayar_saat_ambil', 'disiapkan', 'siap_diambil']) {
      expect((await view(await place(C, status))).qris).toEqual({ payload: qris({ name: 'TOKO C' }), merchantName: 'TOKO C' });
    }
    expect((await view(await place(C, 'baru'))).qris).toBeNull();
    expect((await view(await place(C, 'selesai'))).qris).toBeNull();
    expect((await view(await place(D, 'siap_diambil'))).qris).toBeNull();
  });
});

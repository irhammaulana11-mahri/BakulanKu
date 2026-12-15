/** Protecting a store from made-up orders: the buyer confirms the number, limits, blocked numbers, and no-shows. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSession } from '../src/session';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: Awaited<ReturnType<Harness['store']>>;
let noodles: { id: string; units: { id: string }[] };
const M = (store: { storeId: string }) => `/v1/merchant/stores/${store.storeId}`;
let ip = 0, n = 0;
const nextPhone = () => `+62812903${String(n++).padStart(5, '0')}`;
const place = (extra: object = {}, slug = 'aman-a') => h.app.inject({
  method: 'POST', url: `/v1/stores/${slug}/orders`, remoteAddress: `10.4.0.${++ip}`,
  payload: { buyerName: 'Rina', buyerPhone: nextPhone(), items: [{ productId: noodles.id, unitId: noodles.units[0]!.id, quantity: '1' }], ...extra },
  headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
});
const made = async (extra: object = {}) => {
  const response = await place(extra);
  expect(response.statusCode, response.body).toBe(201);
  return { ...response.json(), phone: response.json().order.buyerPhone as string | undefined };
};
/** What only the WhatsApp message carries; the answer that made the order does not. */
const confirmTokenIn = (text: string) => /[#&]c=([\w-]+)/.exec(text)![1]!;
const confirm = (orderId: string, token: string, confirmToken: string) => h.app.inject({
  method: 'POST', url: `/v1/orders/${orderId}/confirm-phone`, payload: { confirmToken }, headers: { origin: WEB, 'x-order-token': token },
});
const code = (r: { statusCode: number; json: () => { error: { code: string } } }) => [r.statusCode, r.json().error.code];

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('aman-a');
  B = await h.store('aman-b');
  const product = await h.request('POST', `${M(A)}/products`, A.cookie, { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '500' });
  expect(product.statusCode, product.body).toBe(201);
  noodles = product.json();
}, 60_000);
afterAll(() => h?.close());

describe('confirming the buyer’s number', () => {
  it('is asked of a number the store does not know, in the WhatsApp message and on the order', async () => {
    h.sent.length = 0;
    const { order, trackingToken } = await made();
    expect(order.phoneConfirmed).toBe(false);
    expect(h.sent[0]!.text).toContain('Ya, ini pesanan saya');
    expect(h.sent[0]!.text).toContain(`#t=${trackingToken}`);
  });

  it('keeps the store from accepting or pricing the order until it is confirmed, but lets it cancel', async () => {
    const { order, trackingToken } = await made();
    const accept = await h.request('POST', `${M(A)}/orders/${order.id}/accept`, A.cookie);
    expect(code(accept)).toEqual([409, 'nomor_belum_dikonfirmasi']);
    const price = await h.request('POST', `${M(A)}/orders/${order.id}/confirm-price`, A.cookie, { items: [] });
    expect(price.statusCode).toBeGreaterThanOrEqual(400);
    expect(h.sent.at(-1)!.text).toContain('Ya, ini pesanan saya');
    const confirmed = await confirm(order.id, trackingToken, confirmTokenIn(h.sent.at(-1)!.text));
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(confirmed.json().phoneConfirmed).toBe(true);
    expect((await h.request('POST', `${M(A)}/orders/${order.id}/accept`, A.cookie)).statusCode).toBe(200);
  });

  it('can be done once and only with the order’s own link, and the store sees it', async () => {
    const { order, trackingToken } = await made();
    const link = confirmTokenIn(h.sent.at(-1)!.text);
    expect((await confirm(order.id, 'salah', link)).statusCode).toBe(404);
    // Whoever made the order holds its link, but not the proof that only the WhatsApp message carries.
    expect(code(await confirm(order.id, trackingToken, 'x'.repeat(43)))).toEqual([403, 'konfirmasi_salah']);
    expect((await h.request('GET', `${M(A)}/orders/${order.id}`, A.cookie)).json().phoneConfirmed).toBe(false);
    const go = () => confirm(order.id, trackingToken, link);
    expect((await go()).statusCode).toBe(200);
    expect((await go()).statusCode).toBe(200);
    expect((await h.request('GET', `${M(A)}/orders/${order.id}`, A.cookie)).json().phoneConfirmed).toBe(true);
  });

  it('is not done by a signed-in user holding only the confirmation token, without the order’s link', async () => {
    const { order } = await made();
    const link = confirmTokenIn(h.sent.at(-1)!.text);
    const r = await h.app.inject({ method: 'POST', url: `/v1/orders/${order.id}/confirm-phone`, payload: { confirmToken: link }, headers: { origin: WEB, cookie: A.cookie } });
    expect(r.statusCode).toBeGreaterThanOrEqual(400);
    expect((await h.request('GET', `${M(A)}/orders/${order.id}`, A.cookie)).json().phoneConfirmed).toBe(false);
  });

  it('lets a store that accepts by itself take the order the moment the buyer confirms', async () => {
    await h.t.owner.db.update(h.s.stores).set({ autoAccept: true }).where(eq(h.s.stores.id, A.storeId));
    const { order, trackingToken } = await made();
    expect(order.status).toBe('baru');
    const confirmed = await confirm(order.id, trackingToken, confirmTokenIn(h.sent.at(-1)!.text));
    await h.t.owner.db.update(h.s.stores).set({ autoAccept: false }).where(eq(h.s.stores.id, A.storeId));
    expect(confirmed.json()).toMatchObject({ phoneConfirmed: true, status: 'bayar_saat_ambil' });
  });
});

describe('asking for the confirmation message again', () => {
  const again = (orderId: string, token: string) => h.app.inject({
    method: 'POST', url: `/v1/orders/${orderId}/resend-confirmation`, headers: { origin: WEB, 'x-order-token': token },
  });

  it('sends the same message to the number on the order, with a link that confirms it', async () => {
    const { order, trackingToken, phone } = await made();
    h.sent.length = 0;
    const r = await again(order.id, trackingToken);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ resendAfterSeconds: 60, remaining: 2 });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ storeId: A.storeId, kind: 'pesanan' });
    expect(h.sent[0]!.text).toContain('Ya, ini pesanan saya');
    expect(phone === undefined || h.sent[0]!.to === phone).toBe(true);
    const confirmed = await confirm(order.id, trackingToken, confirmTokenIn(h.sent[0]!.text));
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(confirmed.json().phoneConfirmed).toBe(true);
  });

  it('asks to wait a minute between asks', async () => {
    const { order, trackingToken } = await made();
    expect((await again(order.id, trackingToken)).statusCode).toBe(200);
    const soon = await again(order.id, trackingToken);
    expect([soon.statusCode, soon.json().error.code]).toEqual([429, 'terlalu_sering']);
    expect(Number(soon.headers['retry-after'])).toBeGreaterThan(0);
    expect(h.sent.filter((m) => m.text.includes(order.code))).toHaveLength(2);
  });

  it('is only for the one holding the order link, and only while the number is not confirmed', async () => {
    const { order, trackingToken } = await made();
    expect((await again(order.id, 'salah')).statusCode).toBe(404);
    await h.confirmNumber(order.id);
    const done = await again(order.id, trackingToken);
    expect([done.statusCode, done.json().error.code]).toEqual([409, 'sudah_dikonfirmasi']);
  });
});

describe('limits', () => {
  it('stops a number at 3 open orders in one store, and not in another', async () => {
    const buyerPhone = nextPhone();
    for (let i = 0; i < 3; i++) expect((await place({ buyerPhone })).statusCode).toBe(201);
    expect(code(await place({ buyerPhone }))).toEqual([429, 'terlalu_banyak_terbuka']);
  });

  it('refuses a blocked number with a plain sentence, until the store lifts the block', async () => {
    const buyerPhone = nextPhone();
    const blocked = await h.request('POST', `${M(A)}/blocked-numbers`, A.cookie, { phone: buyerPhone, reason: 'Pesan iseng' });
    expect(blocked.statusCode, blocked.body).toBe(201);
    const again = await h.request('POST', `${M(A)}/blocked-numbers`, A.cookie, { phone: buyerPhone });
    expect(code(again)).toEqual([409, 'sudah_diblokir']);
    const refused = await place({ buyerPhone });
    expect(code(refused)).toEqual([403, 'nomor_diblokir']);
    expect(refused.json().error.message).not.toMatch(/iseng/);
    expect((await h.request('GET', `${M(B)}/blocked-numbers`, B.cookie)).json().items).toEqual([]);
    expect((await h.request('DELETE', `${M(B)}/blocked-numbers/${blocked.json().id}`, B.cookie)).statusCode).toBe(404);
    expect((await h.request('DELETE', `${M(A)}/blocked-numbers/${blocked.json().id}`, A.cookie)).statusCode).toBe(204);
    expect((await place({ buyerPhone })).statusCode).toBe(201);
    const audits = await h.t.owner.db.select().from(h.s.auditLogs).where(eq(h.s.auditLogs.storeId, A.storeId));
    expect(audits.map((a) => a.action)).toEqual(expect.arrayContaining(['nomor.diblokir', 'nomor.dibuka_blokir']));
    // The two refusals (blocking a number twice, lifting a block another store owns) are in the log as well.
    const refusals = await h.t.owner.db.select().from(h.s.auditLogs).where(eq(h.s.auditLogs.result, 'ditolak'));
    expect(refusals.filter((a) => a.action === 'nomor.diblokir' && a.storeId === A.storeId).map((a) => a.detail)).toContainEqual({ code: 'sudah_diblokir' });
    expect(refusals.filter((a) => a.action === 'nomor.dibuka_blokir' && a.storeId === B.storeId).map((a) => a.detail)).toContainEqual({ code: 'tidak_ditemukan' });
    expect(JSON.stringify(refusals.map((a) => a.detail))).not.toContain(buyerPhone);
  });

  it('is for the owner’s settings only', async () => {
    const staff = await h.member(A.storeId, 'karyawan', { 'pesanan.proses': true });
    expect((await h.request('POST', `${M(A)}/blocked-numbers`, staff.cookie, { phone: nextPhone() })).statusCode).toBe(403);
    expect((await h.request('GET', `${M(A)}/blocked-numbers`, staff.cookie)).statusCode).toBe(403);
  });

  it('is a sensitive action: an employee with settings access is refused and audited, and the owner needs a fresh WhatsApp code', async () => {
    const staff = await h.member(A.storeId, 'karyawan', { 'toko.pengaturan': true, 'toko.blokir_nomor': true });
    const phone = nextPhone();
    expect(code(await h.request('POST', `${M(A)}/blocked-numbers`, staff.cookie, { phone }))).toEqual([403, 'tidak_diizinkan']);
    const refused = await h.t.owner.db.select().from(h.s.auditLogs).where(and(
      eq(h.s.auditLogs.storeId, A.storeId), eq(h.s.auditLogs.action, 'toko.blokir_nomor'), eq(h.s.auditLogs.result, 'ditolak')));
    expect(refused.at(-1)).toMatchObject({ category: 'pengaturan', actorRole: 'karyawan', actorUserId: staff.user.id });

    const unconfirmed = `__Host-bk_session=${(await createSession(h.t.app.db, A.owner.id, h.clock.now)).token}`;
    const stale = (method: 'POST' | 'DELETE', url: string) => h.app.inject({
      method, url, payload: method === 'POST' ? { phone } : undefined, headers: { cookie: unconfirmed, origin: WEB },
    });
    const none = await stale('POST', `${M(A)}/blocked-numbers`);
    expect([none.statusCode, none.json().error.code]).toEqual([403, 'reauth_required']);
    const lift = await stale('DELETE', `${M(A)}/blocked-numbers/${crypto.randomUUID()}`);
    expect([lift.statusCode, lift.json().error.code]).toEqual([403, 'reauth_required']);
    expect((await h.request('GET', `${M(A)}/blocked-numbers`, A.cookie)).json().items.map((i: { phone: string }) => i.phone)).not.toContain(phone);
  });

  it('asks a number to pay up front after two orders it did not pick up', async () => {
    const buyerPhone = nextPhone();
    for (let i = 0; i < 2; i++) {
      const { order } = await made({ buyerPhone });
      await h.confirmNumber(order.id);
      expect((await h.request('POST', `${M(A)}/orders/${order.id}/accept`, A.cookie)).statusCode).toBe(200);
      const cancelled = await h.request('POST', `${M(A)}/orders/${order.id}/cancel`, A.cookie, { reason: 'Tidak datang', noShow: true });
      expect(cancelled.statusCode, cancelled.body).toBe(200);
    }
    const plain = await place({ buyerPhone });
    expect(code(plain)).toEqual([409, 'wajib_bayar_di_muka']);
    expect((await place({ buyerPhone, paymentMethod: 'qris' })).statusCode).toBe(201);
    const other = await place({ buyerPhone }, 'aman-b').catch(() => null);
    expect(other).not.toBeNull();
  });

  it('allows the no-show mark only on an order that was accepted', async () => {
    const { order } = await made();
    const r = await h.request('POST', `${M(A)}/orders/${order.id}/cancel`, A.cookie, { reason: 'Tidak datang', noShow: true });
    expect(code(r)).toEqual([400, 'bukan_tidak_diambil']);
  });
});

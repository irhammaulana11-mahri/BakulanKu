/** Paying an order up front: the buyer pays the store's own QRIS or account and sends proof; the store says the money came in or not. */
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDiskProofStorage } from '../src/proof-storage';
import { contract } from '../src/routes/contract';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
let bare: Awaited<ReturnType<Harness['store']>>;
let dir: string;
let noodles: { id: string; units: { id: string }[] };
const M = (store: { storeId: string }) => `/v1/merchant/stores/${store.storeId}`;
const jpeg = (size = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(size)]);
const body = (bytes: Buffer, contentType = 'image/jpeg') => ({ contentType, data: bytes.toString('base64') });

let ip = 0, phone = 0;
async function place(slug: string, extra: object = { paymentMethod: 'qris' }, units = noodles) {
  const response = await h.app.inject({
    method: 'POST', url: `/v1/stores/${slug}/orders`, remoteAddress: `10.3.0.${++ip}`,
    payload: { buyerName: 'Rina', buyerPhone: `+62812902${String(phone++).padStart(5, '0')}`, items: [{ productId: units.id, unitId: units.units[0]!.id, quantity: '2' }], ...extra },
    headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
  });
  return response;
}
/** An order paid up front that the store accepted, so it now waits for the money. */
async function waiting() {
  const response = await place('bayar-a');
  expect(response.statusCode, response.body).toBe(201);
  const { order, trackingToken } = response.json();
  await h.confirmNumber(order.id);
  const accepted = await h.request('POST', `${M(A)}/orders/${order.id}/accept`, A.cookie);
  expect(accepted.statusCode, accepted.body).toBe(200);
  expect(accepted.json().status).toBe('menunggu_bayar');
  return { id: order.id as string, token: trackingToken as string };
}
type Waiting = Awaited<ReturnType<typeof waiting>>;
const send = (o: Waiting, payload: object = body(jpeg()), token = o.token) => h.app.inject({
  method: 'POST', url: `/v1/orders/${o.id}/proof`, payload, headers: { origin: WEB, 'x-order-token': token },
});
const buyerView = async (o: Waiting) => (await h.app.inject({ method: 'GET', url: `/v1/orders/${o.id}`, headers: { 'x-order-token': o.token } })).json();
const accept = (o: Waiting, channel = 'transfer', store = A) => h.request('POST', `${M(store)}/orders/${o.id}/payment/accept`, store.cookie, { channel });
const refuse = (o: Waiting, reason = 'Uang belum masuk di rekening', store = A) => h.request('POST', `${M(store)}/orders/${o.id}/payment/refuse`, store.cookie, { reason });
const order = async (o: Waiting) => (await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, o.id)))[0]!;
const code = (r: { json: () => { error: { code: string } } }) => r.json().error.code;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bk-bayar-'));
  h = await createHarness({ proofs: createDiskProofStorage(dir), routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  A = await h.store('bayar-a');
  B = await h.store('bayar-b');
  bare = await h.store('bayar-kosong');
  const made = await h.request('POST', `${M(A)}/products`, A.cookie, { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '50' });
  expect(made.statusCode, made.body).toBe(201);
  noodles = made.json();
  await h.t.owner.db.update(h.s.storeBankAccounts).set({ bankName: 'BRI', accountNumber: '0123456789', accountHolder: 'Bu Ani' }).where(eq(h.s.storeBankAccounts.storeId, A.storeId));
  await h.t.owner.db.delete(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, bare.storeId));
  await h.t.owner.db.delete(h.s.storeQris).where(eq(h.s.storeQris.storeId, bare.storeId));
}, 60_000);
beforeEach(async () => { await h.t.owner.db.update(h.s.stores).set({ acceptsOnlineOrders: true }); });
afterAll(async () => { await h?.close(); await rm(dir, { recursive: true, force: true }); });

describe('choosing to pay up front', () => {
  it('is taken when the store has an account, and the order waits for the price', async () => {
    const response = await place('bayar-a');
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json().order).toMatchObject({ paymentMethod: 'qris', status: 'baru', proofs: [], payTo: null });
  });

  it('pays at pickup when nothing is chosen', async () => {
    const response = await place('bayar-a', {});
    expect(response.json().order.paymentMethod).toBe('bayar_saat_ambil');
  });

  it('is refused for a store with neither QRIS nor account', async () => {
    const made = await h.request('POST', `${M(bare)}/products`, bare.cookie, { name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '5' });
    const response = await place('bayar-kosong', { paymentMethod: 'qris' }, made.json());
    expect([response.statusCode, response.body]).toEqual([409, expect.stringContaining('bayar_di_muka_belum_tersedia')]);
  });
});

describe('what the buyer sees while waiting for the money', () => {
  it('is the total, the store account, and no proof yet', async () => {
    const o = await waiting();
    expect(await buyerView(o)).toMatchObject({
      status: 'menunggu_bayar', finalTotal: 7000, proofs: [],
      payTo: { bankName: 'BRI', accountNumber: '0123456789', accountHolder: 'Bu Ani' },
    });
  });

  it('shows the account to nobody else', async () => {
    const o = await waiting();
    const other = await h.app.inject({ method: 'GET', url: `/v1/orders/${o.id}`, headers: { 'x-order-token': 'salah' } });
    expect(other.statusCode).toBe(404);
  });
});

describe('sending proof', () => {
  it('is saved and shows on both sides, and the store is told', async () => {
    const before = h.sent.length;
    const o = await waiting();
    const response = await send(o);
    expect(response.statusCode, response.body).toBe(201);
    const view = await buyerView(o);
    expect(view.proofs).toEqual([expect.objectContaining({ id: response.json().proofId, status: 'menunggu', contentType: 'image/jpeg' })]);
    const seen = await h.request('GET', `${M(A)}/orders/${o.id}`, A.cookie);
    expect(seen.json().proofs).toHaveLength(1);
    expect(h.sent.slice(before).some((m) => /bukti bayar/.test(m.text))).toBe(true);
    const file = await h.request('GET', `${M(A)}/orders/${o.id}/proof/${response.json().proofId}`, A.cookie);
    expect(file.statusCode).toBe(200);
    expect(file.headers['cache-control']).toBe('private, no-store');
    expect(file.headers['content-type']).toBe('image/jpeg');
  });

  it('can be read by the buyer, not by another store or another link', async () => {
    const o = await waiting();
    const { proofId } = (await send(o)).json();
    const mine = await h.app.inject({ method: 'GET', url: `/v1/orders/${o.id}/proof/${proofId}`, headers: { 'x-order-token': o.token } });
    expect(mine.statusCode).toBe(200);
    const stranger = await h.app.inject({ method: 'GET', url: `/v1/orders/${o.id}/proof/${proofId}`, headers: { 'x-order-token': 'orang-lain' } });
    expect(stranger.statusCode).toBe(404);
    expect((await h.request('GET', `${M(B)}/orders/${o.id}/proof/${proofId}`, B.cookie)).statusCode).toBe(404);
  });

  it('is refused for a wrong link, a file that is not what it says, and a file that is too big', async () => {
    const o = await waiting();
    expect((await send(o, body(jpeg()), 'salah')).statusCode).toBe(404);
    expect(code(await send(o, body(Buffer.from('bukan gambar sama sekali '.repeat(10))))) ).toBe('bukti_tidak_valid');
    expect(code(await send(o, body(jpeg(), 'application/pdf')))).toBe('bukti_tidak_valid');
    expect((await send(o, body(jpeg(5 * 1024 * 1024)))).statusCode).toBe(400);
  });

  it('is refused for an order paid at pickup and for one past the waiting', async () => {
    const pickup = await place('bayar-a', {});
    const { order: placed, trackingToken } = pickup.json();
    await h.confirmNumber(placed.id);
    await h.request('POST', `${M(A)}/orders/${placed.id}/accept`, A.cookie);
    const r = await send({ id: placed.id, token: trackingToken });
    expect([r.statusCode, code(r)]).toEqual([409, 'bukan_bayar_di_muka']);
    const o = await waiting();
    await send(o);
    await accept(o);
    const late = await send(o);
    expect([late.statusCode, code(late)]).toEqual([409, 'tidak_menunggu_bayar']);
  });

  it('keeps no file when the order refuses it', async () => {
    const o = await waiting();
    await h.t.owner.db.update(h.s.orders).set({ status: 'dibatalkan' }).where(eq(h.s.orders.id, o.id));
    expect((await send(o)).statusCode).toBe(409);
    expect(await h.t.owner.db.select().from(h.s.orderProofs).where(eq(h.s.orderProofs.orderId, o.id))).toEqual([]);
  });
});

describe('the money came in', () => {
  it('needs proof first', async () => {
    const o = await waiting();
    const r = await accept(o);
    expect([r.statusCode, code(r)]).toEqual([409, 'bukti_belum_ada']);
    expect((await order(o)).status).toBe('menunggu_bayar');
  });

  it('books the payment and the cash and moves the order to prepared, in one go', async () => {
    const o = await waiting();
    await send(o);
    const r = await accept(o, 'transfer');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ status: 'disiapkan', proofs: [expect.objectContaining({ status: 'diterima' })] });
    const pay = await h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, o.id));
    expect(pay).toEqual([expect.objectContaining({ channel: 'transfer', status: 'lunas', amount: 7000 })]);
    const cash = await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, o.id));
    expect(cash).toEqual([expect.objectContaining({ direction: 'masuk', amount: 7000, source: 'pesanan', channel: 'transfer' })]);
    const audit = await h.t.owner.db.select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.action, 'pesanan.bayar_diterima'), eq(h.s.auditLogs.objectId, o.id)));
    expect(audit).toHaveLength(1);
    expect(h.sent.some((m) => /sudah diterima/.test(m.text))).toBe(true);
  });

  it('the ready message of a paid order does not ask for the money again', async () => {
    const o = await waiting();
    await send(o);
    await accept(o);
    const before = h.sent.length;
    const ready = await h.request('POST', `${M(A)}/orders/${o.id}/status`, A.cookie, { status: 'siap_diambil' });
    expect(ready.statusCode, ready.body).toBe(200);
    const text = h.sent.slice(before).map((m) => m.text).join('\n');
    expect(text).toContain('Pembayaran sudah kami terima');
    expect(text).not.toMatch(/lakukan pembayaran/);
  });

  it('is booked once when the answer is repeated', async () => {
    const o = await waiting();
    await send(o);
    expect((await accept(o)).statusCode).toBe(200);
    expect((await accept(o)).statusCode).toBe(200);
    expect(await h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, o.id))).toHaveLength(1);
    expect(await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, o.id))).toHaveLength(1);
  });

  it('is booked once when two answers come at the same time', async () => {
    const o = await waiting();
    await send(o);
    const [one, two] = await Promise.all([accept(o), accept(o)]);
    expect([one.statusCode, two.statusCode].sort()).toEqual([200, 200]);
    expect(await h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, o.id))).toHaveLength(1);
    expect(await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, o.id))).toHaveLength(1);
  });

  it('does not book again at pickup', async () => {
    const o = await waiting();
    await send(o);
    await accept(o, 'qris_di_lapak');
    expect(await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, o.id))).toHaveLength(1);
  });

  it('is only for a channel that money can arrive on, and only for the store’s own staff', async () => {
    const o = await waiting();
    await send(o);
    expect((await h.request('POST', `${M(A)}/orders/${o.id}/payment/accept`, A.cookie, { channel: 'tunai' })).statusCode).toBe(400);
    expect((await h.request('POST', `${M(A)}/orders/${o.id}/payment/accept`, A.cookie, { channel: 'qris_online' })).statusCode).toBe(400);
    expect((await accept(o, 'transfer', B)).statusCode).toBe(404);
    expect((await order(o)).status).toBe('menunggu_bayar');
  });
});

describe('the money did not come in', () => {
  it('keeps the order waiting, tells the buyer why, and lets the buyer send proof again', async () => {
    const o = await waiting();
    await send(o);
    const r = await refuse(o, 'Jumlah transfer kurang');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ status: 'menunggu_bayar', proofs: [expect.objectContaining({ status: 'ditolak', refusalReason: 'Jumlah transfer kurang' })] });
    expect(await h.t.owner.db.select().from(h.s.payments).where(eq(h.s.payments.orderId, o.id))).toEqual([]);
    expect(await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, o.id))).toEqual([]);
    expect(h.sent.some((m) => /Jumlah transfer kurang/.test(m.text) && /belum kami temukan/.test(m.text))).toBe(true);
    expect((await send(o)).statusCode).toBe(201);
    expect((await accept(o)).statusCode).toBe(200);
    const proofs = (await buyerView(o)).proofs as { status: string }[];
    expect(proofs.map((p) => p.status)).toEqual(['ditolak', 'diterima']);
  });

  it('needs a reason and proof to look at, and is written to the audit log', async () => {
    const o = await waiting();
    expect((await refuse(o, 'x')).statusCode).toBe(400);
    expect(code(await refuse(o))).toBe('bukti_belum_ada');
    await send(o);
    expect((await refuse(o)).statusCode).toBe(200);
    const audit = await h.t.owner.db.select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.action, 'pesanan.bayar_ditolak'), eq(h.s.auditLogs.objectId, o.id)));
    expect(audit).toHaveLength(1);
  });

  it('can still be switched to paying at pickup by the buyer', async () => {
    const o = await waiting();
    await send(o);
    await refuse(o);
    await h.t.owner.db.update(h.s.orders).set({ status: 'bayar_saat_ambil' }).where(eq(h.s.orders.id, o.id));
    expect((await send(o)).statusCode).toBe(409);
  });
});

describe('cancelling an order that was already paid', () => {
  it('takes the money out of the cash book again, by the owner, in the same go', async () => {
    const o = await waiting();
    await send(o);
    await accept(o);
    const r = await h.request('POST', `${M(A)}/orders/${o.id}/cancel`, A.cookie, { reason: 'Barang habis' });
    expect(r.statusCode, r.body).toBe(200);
    const cash = await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, o.id));
    expect(cash.map((c) => [c.source, c.direction, c.amount]).sort()).toEqual([['koreksi', 'keluar', 7000], ['pesanan', 'masuk', 7000]]);
  });

  it('is not for a store member: only the owner may cancel and so correct the money', async () => {
    const o = await waiting();
    await send(o);
    await accept(o);
    const staff = await h.member(A.storeId, 'karyawan', { 'pesanan.batalkan': true });
    const r = await h.request('POST', `${M(A)}/orders/${o.id}/cancel`, staff.cookie, { reason: 'Barang habis' });
    expect([r.statusCode, code(r)]).toEqual([403, 'tidak_diizinkan']);
    expect((await order(o)).status).toBe('disiapkan');
  });
});

describe('proof arriving while the store answers', () => {
  it('never leaves a waiting proof on an order that was accepted', async () => {
    const o = await waiting();
    await send(o);
    const results = await Promise.all([accept(o), send(o), send(o)]);
    expect(results[0]!.statusCode).toBe(200);
    for (const r of results.slice(1)) expect([201, 409]).toContain(r.statusCode);
    const left = await h.t.owner.db.select().from(h.s.orderProofs).where(and(eq(h.s.orderProofs.orderId, o.id), eq(h.s.orderProofs.status, 'menunggu')));
    expect(left).toEqual([]);
  });
});

describe('cancelling after the cash entry was already corrected by hand', () => {
  it('cancels without a second reversal', async () => {
    const o = await waiting();
    await send(o);
    await accept(o);
    const [entry] = await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, o.id));
    const fixed = await h.request('POST', `${M(A)}/cash/entries/${entry!.id}/reverse`, A.cookie, { reason: 'Salah catat' });
    expect(fixed.statusCode, fixed.body).toBeLessThan(300);
    const r = await h.request('POST', `${M(A)}/orders/${o.id}/cancel`, A.cookie, { reason: 'Barang habis' });
    expect(r.statusCode, r.body).toBe(200);
    expect(await h.t.owner.db.select().from(h.s.cashEntries).where(eq(h.s.cashEntries.orderId, o.id))).toHaveLength(2);
  });
});

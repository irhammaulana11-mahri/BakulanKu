/** C13 + T20: the merchant's side of an order: board, accept, confirm the price, prepare, cancel. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
type Product = { id: string; units: { id: string; name: string }[] };
let noodles: Product, rice: Product, shallot: Product, garlic: Product;
const line = (p: Product, quantity: string, extra: object = {}) => ({ productId: p.id, unitId: p.units[0]!.id, quantity, ...extra });

let ip = 0, phone = 0;
async function place(items: object[]) {
  const response = await h.app.inject({
    method: 'POST', url: '/v1/stores/lapak-bu-ani/orders', remoteAddress: `10.2.0.${++ip}`,
    payload: { buyerName: 'Rina', buyerPhone: `+62812901${String(phone++).padStart(5, '0')}`, items },
    headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
  });
  expect(response.statusCode, response.body).toBe(201);
  const body = response.json();
  await h.confirmNumber(body.order.id);
  return { id: body.order.id as string, token: body.trackingToken as string, items: body.order.items as { id: string; productId: string }[],
    item: (p: Product) => body.order.items.find((i: { productId: string }) => i.productId === p.id).id as string };
}
type Order = Awaited<ReturnType<typeof place>>;
const act = (order: Order, path: string, body?: object, cookie = A.cookie, store = A) =>
  h.request('POST', `${M(store.storeId)}/orders/${order.id}/${path}`, cookie, body);
const detail = async (order: Order, cookie = A.cookie) =>
  (await h.request('GET', `${M(A.storeId)}/orders/${order.id}`, cookie)).json();
const buyerView = async (order: Order) =>
  (await h.app.inject({ method: 'GET', url: `/v1/orders/${order.id}`, headers: { 'x-order-token': order.token } })).json();
const ok = (response: { statusCode: number; body: string }) => expect(response.statusCode, response.body).toBe(200);
const refused = (response: { statusCode: number; json: () => { error: { code: string } } }, status: number, code: string) =>
  expect([response.statusCode, response.json().error.code]).toEqual([status, code]);
const setPrice = (p: Product, price: number) => h.request('PUT', `${M(A.storeId)}/daily-prices`, A.cookie, { items: [{ productId: p.id, price }] });

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-bu-ani');
  B = await h.store('lapak-lain');
  const create = async (payload: object) => {
    const response = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, payload);
    expect(response.statusCode, response.body).toBe(201);
    return response.json() as Product;
  };
  noodles = await create({ name: 'Mi goreng', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '10' });
  rice = await create({ name: 'Beras curah', kind: 'timbang', unit: 'kg', price: 13000 });
  shallot = await create({ name: 'Bawang merah', kind: 'timbang', unit: 'kg', price: 40000 });
  garlic = await create({ name: 'Bawang putih', kind: 'timbang', unit: 'kg', price: 38000 });
}, 60_000);
afterAll(() => h?.close());

describe('order board', () => {
  it('lists the store’s orders newest first with what blocks a direct accept', async () => {
    const older = await place([line(noodles, '2')]);
    const newer = await place([line(rice, '1'), line(noodles, '50')]);
    const response = await h.request('GET', `${M(A.storeId)}/orders?status=baru`, A.cookie);
    ok(response);
    const items = response.json().items as { id: string }[];
    expect(items.findIndex((o) => o.id === newer.id)).toBeLessThan(items.findIndex((o) => o.id === older.id));
    expect(await detail(older)).toMatchObject({ canAcceptDirectly: true, buyerPhone: expect.stringMatching(/^\+62/), pickupCode: null });
    const blocked = await detail(newer);
    expect(blocked.canAcceptDirectly).toBe(false);
    expect(blocked.items.map((i: { productName: string; acceptBlocker: string; availableStock: string | null }) =>
      [i.productName, i.acceptBlocker, i.availableStock])).toEqual(expect.arrayContaining([
      ['Beras curah', 'perlu_konfirmasi', null], ['Mi goreng', 'stok_kurang', '10'],
    ]));
  });

  it('hides another store’s orders', async () => {
    const order = await place([line(noodles, '1')]);
    refused(await h.request('GET', `${M(B.storeId)}/orders/${order.id}`, B.cookie), 404, 'pesanan_tidak_ditemukan');
    refused(await act(order, 'accept', undefined, B.cookie, B), 404, 'pesanan_tidak_ditemukan');
  });
});

describe('accepting directly', () => {
  it('keeps the ordered prices and tells the buyer the total, with the link', async () => {
    const order = await place([line(noodles, '2')]);
    h.sent.length = 0;
    const response = await act(order, 'accept');
    ok(response);
    expect(response.json()).toMatchObject({ status: 'bayar_saat_ambil', finalTotal: 7000, canAcceptDirectly: false });
    expect(h.sent).toHaveLength(1);
    // A message from the store to its buyer names the store, so its own WhatsApp session can carry it.
    expect(h.sent[0]!.storeId).toBe(A.storeId);
    expect(h.sent[0]!.text).toContain('Rp7.000');
    expect(h.sent[0]!.text).toContain(`${WEB}/pesanan/${order.id}#t=${order.token}`);
    refused(await act(order, 'accept'), 409, 'status_tidak_cocok');
    await act(order, 'cancel', { reason: 'Bereskan stok' });
  });

  it('never lets two accepts at once promise more than the stock', async () => {
    const orders = [await place([line(noodles, '6')]), await place([line(noodles, '6')])];
    const answers = await Promise.all(orders.map((o) => act(o, 'accept')));
    expect(answers.map((a) => a.statusCode).sort()).toEqual([200, 409]);
    expect(answers.find((a) => a.statusCode === 409)!.json().error.code).toBe('stok_kurang');
    await Promise.all(orders.map((o) => act(o, 'cancel', { reason: 'Bereskan stok' })));
  });

  it('refuses goods that must be weighed first', async () => {
    refused(await act(await place([line(rice, '1')]), 'accept'), 409, 'perlu_konfirmasi');
  });
});

describe('a message that did not arrive', () => {
  const markFailed = (order: Order) => h.t.owner.db.update(h.s.orders).set({ waMessageStatus: 'gagal', waMessageAt: new Date() }).where(eq(h.s.orders.id, order.id));

  it('shows on the order, and is said again once, rebuilt from the order as it now stands', async () => {
    const order = await place([line(noodles, '2')]);
    ok(await act(order, 'accept'));
    expect((await detail(order)).messageStatus).toBeNull();
    // Nothing failed yet: nothing to send again.
    refused(await act(order, 'resend-message'), 409, 'tidak_perlu_kirim_ulang');

    await markFailed(order);
    expect((await detail(order)).messageStatus).toBe('gagal');
    h.sent.length = 0;
    const again = await act(order, 'resend-message');
    ok(again);
    expect(again.json().messageStatus).toBeNull();
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ storeId: A.storeId, orderId: order.id });
    expect(h.sent[0]!.text).toContain('Rp7.000');
    // The tap clears the mark, so a second tap before the outcome is known queues nothing.
    refused(await act(order, 'resend-message'), 409, 'tidak_perlu_kirim_ulang');
    expect(h.sent).toHaveLength(1);
    await act(order, 'cancel', { reason: 'Bereskan stok' });
  });

  it('is for the store of the order, and not for a plain customer', async () => {
    const order = await place([line(noodles, '1')]);
    await markFailed(order);
    expect((await act(order, 'resend-message', undefined, B.cookie, B)).statusCode).toBe(404);
    const staff = await h.member(A.storeId, 'pembeli');
    expect((await act(order, 'resend-message', undefined, staff.cookie)).statusCode).toBeGreaterThanOrEqual(403);
    await act(order, 'cancel', { reason: 'Bereskan stok' });
  });
});

describe('confirming the price', () => {
  it('uses the price of the day it is confirmed, on the weighed quantity', async () => {
    const order = await place([line(rice, '1'), line(noodles, '1')]);
    await setPrice(rice, 14000);
    h.sent.length = 0;
    const response = await act(order, 'confirm-price', { items: [
      { itemId: order.item(rice), status: 'tersedia', finalQuantity: '1.105' },
      { itemId: order.item(noodles), status: 'habis' },
    ] });
    await setPrice(rice, 13000);
    ok(response);
    expect(response.json()).toMatchObject({ status: 'bayar_saat_ambil', finalTotal: 15500 });
    expect(response.json().history.map((x: { status: string }) => x.status)).toEqual(['baru', 'konfirmasi_harga', 'bayar_saat_ambil']);
    expect(h.sent[0]!.text).toContain('Rp15.500');
  });

  it('needs every ordered line exactly once and whole numbers for counted goods', async () => {
    const order = await place([line(rice, '1'), line(noodles, '1')]);
    refused(await act(order, 'confirm-price', { items: [{ itemId: order.item(rice), status: 'habis' }] }), 400, 'barang_belum_lengkap');
    refused(await act(order, 'confirm-price', { items: [
      { itemId: order.item(rice), status: 'habis' }, { itemId: order.item(noodles), status: 'tersedia', finalQuantity: '1.5' },
    ] }), 400, 'jumlah_pecahan');
    expect((await detail(order)).status).toBe('baru');
  });

  it('cancels the order by itself when nothing is left', async () => {
    const order = await place([line(rice, '1')]);
    const response = await act(order, 'confirm-price', { items: [{ itemId: order.item(rice), status: 'habis' }] });
    expect(response.json()).toMatchObject({ status: 'dibatalkan', finalTotal: 0 });
  });

  it('offers a substitute only where the buyer allowed it, and waits for the answer', async () => {
    const strict = await place([line(shallot, '1')]);
    const offer = (o: Order) => ({ items: [{ itemId: o.item(shallot), status: 'diganti', productId: garlic.id, unitId: garlic.units[0]!.id, finalQuantity: '0.5' }] });
    refused(await act(strict, 'confirm-price', offer(strict)), 400, 'tidak_boleh_diganti');

    const order = await place([line(shallot, '1', { allowSubstitute: true })]);
    const response = await act(order, 'confirm-price', offer(order));
    ok(response);
    expect(response.json()).toMatchObject({ status: 'konfirmasi_harga', finalTotal: 19000 });
    expect(response.json().items).toEqual(expect.arrayContaining([
      expect.objectContaining({ productName: 'Bawang merah', status: 'diganti', finalSubtotal: 0 }),
      expect.objectContaining({ productName: 'Bawang putih', approval: 'menunggu', finalSubtotal: 19000, replacesItemId: order.item(shallot) }),
    ]));
    refused(await act(order, 'status', { status: 'disiapkan' }), 409, 'status_tidak_cocok');
    expect((await buyerView(order)).status).toBe('konfirmasi_harga');

    const substitute = response.json().items.find((i: { approval: string | null }) => i.approval === 'menunggu').id;
    const withdrawn = await act(order, `items/${substitute}/withdraw-substitute`);
    ok(withdrawn);
    expect(withdrawn.json()).toMatchObject({ status: 'dibatalkan', finalTotal: 0 });
    refused(await act(order, `items/${substitute}/withdraw-substitute`), 409, 'status_tidak_cocok');
  });
});

describe('preparing and cancelling', () => {
  const accepted = async () => {
    const order = await place([line(noodles, '1')]);
    ok(await act(order, 'accept'));
    return order;
  };

  it('moves to prepared and ready, and sends the buyer a code the merchant does not see', async () => {
    const first = await accepted();
    const second = await accepted();
    for (const order of [first, second]) {
      ok(await act(order, 'status', { status: 'disiapkan' }));
      h.sent.length = 0;
      const ready = await act(order, 'status', { status: 'siap_diambil' });
      ok(ready);
      expect(ready.json()).toMatchObject({ status: 'siap_diambil', pickupCode: null });
      const code = (await buyerView(order)).pickupCode as string;
      expect(code).toMatch(/^\d{4}$/);
      expect(h.sent[0]!.text).toContain(code);
      // Sending the same step again changes nothing and sends nothing.
      ok(await act(order, 'status', { status: 'siap_diambil' }));
      expect(h.sent).toHaveLength(1);
      expect((await buyerView(order)).pickupCode).toBe(code);
    }
    expect((await buyerView(first)).pickupCode).not.toBe((await buyerView(second)).pickupCode);
    refused(await act(first, 'status', { status: 'disiapkan' }), 409, 'status_tidak_cocok');
    await Promise.all([first, second].map((o) => act(o, 'cancel', { reason: 'Bereskan stok' })));
  });

  it('only the owner cancels; both the cancel and a refused attempt are audited', async () => {
    const order = await accepted();
    const staff = await h.member(A.storeId, 'karyawan', { 'pesanan.konfirmasi_harga': true });
    expect((await act(order, 'cancel', { reason: 'Coba batalkan' }, staff.cookie)).statusCode).toBe(403);
    h.sent.length = 0;
    const response = await act(order, 'cancel', { reason: 'Barang rusak' });
    expect(response.json().status).toBe('dibatalkan');
    expect(h.sent[0]!.text).toContain('Barang rusak');
    const logs = await h.t.owner.db.select().from(h.s.auditLogs).where(and(
      eq(h.s.auditLogs.storeId, A.storeId), eq(h.s.auditLogs.action, 'pesanan.batalkan')));
    expect(logs.filter((l) => l.objectId === order.id)).toEqual([
      expect.objectContaining({ result: 'berhasil', reason: 'Barang rusak', actorUserId: A.owner.id }),
    ]);
    expect(logs.some((l) => l.result === 'ditolak' && l.actorUserId === staff.user.id)).toBe(true);
    refused(await act(order, 'cancel', { reason: 'Sekali lagi' }), 409, 'status_tidak_cocok');
    // A refusal for a business reason (not only a missing permission) is audited too, with its code and without the order's data.
    const after = await h.t.owner.db.select().from(h.s.auditLogs).where(and(
      eq(h.s.auditLogs.objectId, order.id), eq(h.s.auditLogs.action, 'pesanan.batalkan'), eq(h.s.auditLogs.result, 'ditolak')));
    expect(after).toEqual([expect.objectContaining({ actorUserId: A.owner.id, reason: 'Sekali lagi', detail: { code: 'status_tidak_cocok' } })]);
  });
});

describe('delivery orders (CR gratis ongkir, Task 7)', () => {
  let repeatPhone = 0;
  const deliveryBody = (extra: object = {}) => ({ method: 'kirim' as const, address: 'Dekat', latitude: -7.251, longitude: 112.751, ...extra });

  async function placeDelivery(items: object[], extra: object = {}) {
    const response = await h.app.inject({
      method: 'POST', url: '/v1/stores/lapak-bu-ani/orders', remoteAddress: `10.2.1.${++ip}`,
      payload: {
        buyerName: 'Rina', buyerPhone: `+62812902${String(phone++).padStart(5, '0')}`,
        items, paymentMethod: 'qris', delivery: deliveryBody(), ...extra,
      },
      headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
    });
    expect(response.statusCode, response.body).toBe(201);
    const body = response.json();
    await h.confirmNumber(body.order.id);
    return { id: body.order.id as string, token: body.trackingToken as string, items: body.order.items as { id: string; productId: string }[],
      item: (p: Product) => body.order.items.find((i: { productId: string }) => i.productId === p.id).id as string };
  }

  /** Backdated history rows so a phone counts as a repeat online buyer, letting it skip the delivery prepayment requirement. */
  async function completedRows(phone: string, count: number) {
    await h.t.owner.db.insert(h.s.orders).values(Array.from({ length: count }, () => ({
      storeId: A.storeId, buyerName: 'Pelanggan lama', buyerPhone: phone, source: 'web' as const, status: 'selesai' as const,
      estimatedTotal: 10_000, finalTotal: 10_000, trackingTokenHash: crypto.randomUUID(),
    })));
  }

  beforeAll(async () => {
    await h.t.owner.db.update(h.s.stores).set({
      deliveryEnabled: true, deliveryRadiusKm: '1.00', deliveryFee: 2000,
      latitude: '-7.250000', longitude: '112.750000',
    }).where(eq(h.s.stores.id, A.storeId));
  });

  it('shows delivery info on a merchant order, and includes the fee in the final total (direct accept)', async () => {
    const order = await placeDelivery([line(noodles, '1')]);
    ok(await act(order, 'accept'));
    const view = await detail(order);
    expect(view.delivery).toMatchObject({ method: 'kirim', fee: 2000 });
    expect(view.finalTotal).toBe(3500 + 2000);
    await act(order, 'cancel', { reason: 'Bereskan stok' });
  });

  it('includes the fee in the final total when the price is confirmed instead of accepted directly', async () => {
    const order = await placeDelivery([line(rice, '1')]);
    const response = await act(order, 'confirm-price', { items: [{ itemId: order.item(rice), status: 'tersedia', finalQuantity: '1' }] });
    ok(response);
    expect(response.json()).toMatchObject({ finalTotal: 13000 + 2000 });
    expect(response.json().delivery).toMatchObject({ method: 'kirim', fee: 2000 });
  });

  it('sends the delivery WA text, not the pickup one, when a delivery order becomes ready', async () => {
    const phone = `+62812903${String(repeatPhone++).padStart(5, '0')}`;
    await completedRows(phone, 4);
    const order = await placeDelivery([line(noodles, '1')], { buyerPhone: phone, paymentMethod: 'bayar_saat_ambil' });
    ok(await act(order, 'accept'));
    ok(await act(order, 'status', { status: 'disiapkan' }));
    h.sent.length = 0;
    const ready = await act(order, 'status', { status: 'siap_diambil' });
    ok(ready);
    const code = (await buyerView(order)).pickupCode as string;
    expect(h.sent[0]!.text).toContain(code);
    expect(h.sent[0]!.text).not.toMatch(/datang|ambil di/i);
    await act(order, 'cancel', { reason: 'Bereskan stok' });
  });

  it('an in-flight delivery order keeps its delivery info and fee after the store turns delivery off', async () => {
    const order = await placeDelivery([line(noodles, '1')]);
    ok(await act(order, 'accept'));
    await h.t.owner.db.update(h.s.stores).set({ deliveryEnabled: false }).where(eq(h.s.stores.id, A.storeId));
    const view = await detail(order);
    expect(view.delivery).toMatchObject({ method: 'kirim', fee: 2000 });
    expect(view.finalTotal).toBe(3500 + 2000);
    await h.t.owner.db.update(h.s.stores).set({ deliveryEnabled: true }).where(eq(h.s.stores.id, A.storeId));
    await act(order, 'cancel', { reason: 'Bereskan stok' });
  });
});

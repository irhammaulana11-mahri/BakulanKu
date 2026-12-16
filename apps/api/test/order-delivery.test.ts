/**
 * CR gratis ongkir (Task 6): the three refusal gates on order creation (delivery off, out of radius, new buyer without
 * prepayment) and the freezing of the computed fee and distance onto the order, never recomputed later.
 */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, WEB, type Harness } from './harness';

type Product = { id: string; units: { id: string }[] };

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>; // delivery on: -7.250000,112.750000, radius 1.00 km, fee 2000
let off: Awaited<ReturnType<Harness['store']>>; // delivery never turned on
let other: Awaited<ReturnType<Harness['store']>>; // a second, separate store, for cross-store isolation
let item: Product;
let itemOff: Product;
const itemsTotal = 10_000;

const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
let ip = 0, n = 0;
const nextPhone = () => `+62812905${String(n++).padStart(5, '0')}`;

/** Places an order at the main delivery-enabled store ("kirim-a"). */
function order(extra: Record<string, unknown> = {}) {
  const buyerPhone = (extra.buyerPhone as string | undefined) ?? nextPhone();
  return h.app.inject({
    method: 'POST', url: '/v1/stores/kirim-a/orders', remoteAddress: `10.4.9.${++ip}`,
    payload: { buyerName: 'Rina', items: [{ productId: item.id, unitId: item.units[0]!.id, quantity: '1' }], ...extra, buyerPhone },
    headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
  });
}

/** Places an order at another store, by slug and its own product. */
function orderAt(slug: string, product: Product, extra: Record<string, unknown> = {}) {
  const buyerPhone = (extra.buyerPhone as string | undefined) ?? nextPhone();
  return h.app.inject({
    method: 'POST', url: `/v1/stores/${slug}/orders`, remoteAddress: `10.4.10.${++ip}`,
    payload: { buyerName: 'Rina', items: [{ productId: product.id, unitId: product.units[0]!.id, quantity: '1' }], ...extra, buyerPhone },
    headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
  });
}

/** Backdated history rows for `riwayat_selesai_pembeli`, the same kind of direct insert used for ringkasan_ulasan_toko in order-review.test.ts. */
async function completedRows(storeId: string, phone: string, count: number, source: 'web' | 'kasir') {
  await h.t.owner.db.insert(h.s.orders).values(Array.from({ length: count }, () => ({
    storeId, buyerName: 'Pelanggan lama', buyerPhone: phone, source, status: 'selesai' as const,
    estimatedTotal: 10_000, finalTotal: 10_000, trackingTokenHash: crypto.randomUUID(),
  })));
}

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('kirim-a');
  off = await h.store('kirim-mati');
  other = await h.store('kirim-lain');
  await h.t.owner.db.update(h.s.stores).set({
    deliveryEnabled: true, deliveryRadiusKm: '1.00', deliveryFee: 2000,
    latitude: '-7.250000', longitude: '112.750000',
  }).where(eq(h.s.stores.id, A.storeId));

  const resA = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, { name: 'Beras', kind: 'kemasan', unit: 'pcs', price: itemsTotal, initialStock: '1000' });
  expect(resA.statusCode, resA.body).toBe(201);
  item = resA.json();
  const resOff = await h.request('POST', `${M(off.storeId)}/products`, off.cookie, { name: 'Beras', kind: 'kemasan', unit: 'pcs', price: itemsTotal, initialStock: '1000' });
  expect(resOff.statusCode, resOff.body).toBe(201);
  itemOff = resOff.json();
}, 60_000);
afterAll(() => h?.close());

describe('ordering with delivery', () => {
  it('is refused when the store has not turned delivery on', async () => {
    const res = await orderAt('kirim-mati', itemOff, { delivery: { method: 'kirim', address: 'Jl. Mawar 1', latitude: -7.26, longitude: 112.76 } });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().error.code).toBe('pengiriman_tidak_tersedia');
  });

  it('is refused outside the store\'s delivery radius', async () => {
    const res = await order({ delivery: { method: 'kirim', address: 'Jauh', latitude: -7.35, longitude: 112.85 } });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().error.code).toBe('di_luar_jangkauan_kirim');
  });

  it('a new buyer (no history) must prepay for delivery', async () => {
    const res = await order({ paymentMethod: 'bayar_saat_ambil', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().error.code).toBe('wajib_bayar_dimuka_pelanggan_baru');
  });

  it('accepts a prepaid delivery order within radius, freezing the fee and distance', async () => {
    const res = await order({ paymentMethod: 'qris', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().order.delivery).toMatchObject({ method: 'kirim', address: 'Dekat', fee: 2000 });
    expect(res.json().order.delivery.distanceKm).toBe(0.16); // stored with 2-decimal precision
    expect(res.json().order.estimatedTotal).toBe(itemsTotal + 2000);
  });

  it('a repeat online buyer (more than 3 completed orders here) may pick COD for delivery', async () => {
    const phone = nextPhone();
    await completedRows(A.storeId, phone, 4, 'web');
    const res = await order({ buyerPhone: phone, paymentMethod: 'bayar_saat_ambil', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(201);
  });

  it('kasir sales at this phone number do not count toward "repeat buyer"', async () => {
    const phone = nextPhone();
    await completedRows(A.storeId, phone, 4, 'kasir');
    const res = await order({ buyerPhone: phone, paymentMethod: 'bayar_saat_ambil', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().error.code).toBe('wajib_bayar_dimuka_pelanggan_baru');
  });

  it('a phone\'s completed history at a different store does not count here', async () => {
    const phone = nextPhone();
    await completedRows(other.storeId, phone, 4, 'web');
    const res = await order({ buyerPhone: phone, paymentMethod: 'bayar_saat_ambil', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().error.code).toBe('wajib_bayar_dimuka_pelanggan_baru');
  });

  it('tells a new buyer to pick up when the store can no longer take prepayment, instead of sending them in a circle', async () => {
    const noPay = await h.store('kirim-tanpa-bayar');
    await h.t.owner.db.update(h.s.stores).set({
      deliveryEnabled: true, deliveryRadiusKm: '1.00', deliveryFee: 2000, latitude: '-7.250000', longitude: '112.750000',
    }).where(eq(h.s.stores.id, noPay.storeId));
    await h.t.owner.db.delete(h.s.storeQris).where(eq(h.s.storeQris.storeId, noPay.storeId));
    await h.t.owner.db.delete(h.s.storeBankAccounts).where(eq(h.s.storeBankAccounts.storeId, noPay.storeId));
    const can = await h.t.owner.db.execute<{ ok: boolean }>(sql`select toko_bisa_bayar_di_muka(${noPay.storeId}) as ok`);
    expect(can.rows[0]?.ok).toBe(false); // the precondition: this store cannot take prepayment
    const made = await h.request('POST', `${M(noPay.storeId)}/products`, noPay.cookie, { name: 'Beras', kind: 'kemasan', unit: 'pcs', price: itemsTotal, initialStock: '1000' });
    const product = made.json() as Product;
    const point = { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 };

    // Cash on delivery for a new buyer: refused, and the message does not tell them to prepay (which the store cannot take).
    const cod = await orderAt('kirim-tanpa-bayar', product, { paymentMethod: 'bayar_saat_ambil', delivery: point });
    expect(cod.statusCode, cod.body).toBe(409);
    expect(cod.json().error.message).toMatch(/ambil sendiri/i);
    expect(cod.json().error.message).not.toMatch(/pilih "bayar di muka"/i);
    expect(cod.json().error.code).toBe('bayar_di_muka_belum_tersedia');
    // Prepaying is refused too, and that message points to picking up, not to cash on delivery.
    const prepay = await orderAt('kirim-tanpa-bayar', product, { paymentMethod: 'qris', delivery: point });
    expect(prepay.statusCode, prepay.body).toBe(409);
    expect(prepay.json().error.message).toMatch(/ambil sendiri/i);
    // Picking up still works for the same buyer.
    const pickup = await orderAt('kirim-tanpa-bayar', product, { paymentMethod: 'bayar_saat_ambil', delivery: { method: 'ambil_sendiri' } });
    expect(pickup.statusCode, pickup.body).toBe(201);
  });

  it('accepts a point exactly at the radius, refuses one just past it', async () => {
    const at = await order({ paymentMethod: 'qris', delivery: { method: 'kirim', address: 'Pas di batas', latitude: -7.258993, longitude: 112.75 } });
    expect(at.statusCode, at.body).toBe(201);
    const past = await order({ paymentMethod: 'qris', delivery: { method: 'kirim', address: 'Lewat sedikit', latitude: -7.259093, longitude: 112.75 } });
    expect(past.statusCode, past.body).toBe(409);
    expect(past.json().error.code).toBe('di_luar_jangkauan_kirim');
  });

  it('defaults to ambil_sendiri and needs no delivery fields', async () => {
    const res = await order({});
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().order.delivery).toEqual({ method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 });
  });

  it('freezes the fee and distance: changing the store\'s settings afterward does not change an existing order', async () => {
    const res = await order({ paymentMethod: 'qris', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(201);
    const orderId = res.json().order.id as string;
    await h.t.owner.db.update(h.s.stores).set({ deliveryFee: 9_999, deliveryRadiusKm: '0.01' }).where(eq(h.s.stores.id, A.storeId));
    const after = await h.app.inject({ method: 'GET', url: `/v1/orders/${orderId}`, headers: { 'x-order-token': res.json().trackingToken } });
    expect(after.json().delivery).toMatchObject({ fee: 2000 });
    expect(after.json().estimatedTotal).toBe(itemsTotal + 2000);
    // restore, so later tests in this file keep seeing the original settings
    await h.t.owner.db.update(h.s.stores).set({ deliveryFee: 2000, deliveryRadiusKm: '1.00' }).where(eq(h.s.stores.id, A.storeId));
  });
});

describe('the delivery fee stays in the final total on every path that sets it', () => {
  const near = { method: 'kirim', address: 'Jl. Dekat 2', latitude: -7.251, longitude: 112.751 };
  const confirmTokenIn = (text: string) => /[#&]c=([\w-]+)/.exec(text)![1]!;

  it('an order the store accepts by itself, at the buyer\'s confirmation, keeps the fee', async () => {
    await h.t.owner.db.update(h.s.stores).set({ autoAccept: true }).where(eq(h.s.stores.id, A.storeId));
    try {
      const res = await order({ paymentMethod: 'qris', delivery: near });
      expect(res.statusCode, res.body).toBe(201);
      const { order: made, trackingToken } = res.json();
      const confirmed = await h.app.inject({
        method: 'POST', url: `/v1/orders/${made.id}/confirm-phone`, payload: { confirmToken: confirmTokenIn(h.sent.at(-1)!.text) },
        headers: { origin: WEB, 'x-order-token': trackingToken },
      });
      expect(confirmed.statusCode, confirmed.body).toBe(200);
      expect(confirmed.json()).toMatchObject({ status: 'menunggu_bayar', finalTotal: itemsTotal + 2000 });
    } finally {
      await h.t.owner.db.update(h.s.stores).set({ autoAccept: false }).where(eq(h.s.stores.id, A.storeId));
    }
  });

  it('a substitute the buyer accepts keeps the fee in the final total', async () => {
    const make = async (payload: object) => {
      const r = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, payload);
      expect(r.statusCode, r.body).toBe(201);
      return r.json() as Product;
    };
    const shallot = await make({ name: 'Bawang merah', kind: 'timbang', unit: 'kg', price: 40_000 });
    const garlic = await make({ name: 'Bawang putih', kind: 'timbang', unit: 'kg', price: 38_000 });
    const res = await order({
      paymentMethod: 'qris', delivery: near,
      items: [{ productId: shallot.id, unitId: shallot.units[0]!.id, quantity: '1', allowSubstitute: true }, { productId: item.id, unitId: item.units[0]!.id, quantity: '1' }],
    });
    expect(res.statusCode, res.body).toBe(201);
    const { order: made, trackingToken } = res.json();
    await h.confirmNumber(made.id);
    const lineOf = (p: Product) => (made.items as { id: string; productId: string }[]).find((i) => i.productId === p.id)!.id;
    const priced = await h.request('POST', `${M(A.storeId)}/orders/${made.id}/confirm-price`, A.cookie, { items: [
      { itemId: lineOf(shallot), status: 'diganti', productId: garlic.id, unitId: garlic.units[0]!.id, finalQuantity: '0.5' },
      { itemId: lineOf(item), status: 'tersedia', finalQuantity: '1' },
    ] });
    expect(priced.statusCode, priced.body).toBe(200);
    expect(priced.json().finalTotal).toBe(19_000 + itemsTotal + 2000);
    const substitute = priced.json().items.find((i: { approval: string | null }) => i.approval === 'menunggu').id as string;
    const answered = await h.app.inject({
      method: 'POST', url: `/v1/orders/${made.id}/substitutions`, payload: { answers: [{ itemId: substitute, approve: true }] },
      headers: { origin: WEB, 'x-order-token': trackingToken },
    });
    expect(answered.statusCode, answered.body).toBe(200);
    expect(answered.json()).toMatchObject({ status: 'menunggu_bayar', finalTotal: 19_000 + itemsTotal + 2000 });
  });
});

describe('an add-on to a delivery order', () => {
  it('is delivered too, to the same address and point, with no second delivery fee', async () => {
    const res = await order({ paymentMethod: 'qris', delivery: { method: 'kirim', address: 'Jl. Melati 3', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(201);
    const { order: parent, trackingToken } = res.json();
    await h.confirmNumber(parent.id);
    const added = await h.app.inject({
      method: 'POST', url: `/v1/orders/${parent.id}/add-on`, remoteAddress: `10.4.11.${++ip}`,
      payload: { items: [{ productId: item.id, unitId: item.units[0]!.id, quantity: '1' }] },
      headers: { origin: WEB, 'x-order-token': trackingToken },
    });
    expect(added.statusCode, added.body).toBe(201);
    const child = added.json().order;
    expect(child.delivery).toEqual({ method: 'kirim', address: 'Jl. Melati 3', latitude: -7.251, longitude: 112.751, distanceKm: parent.delivery.distanceKm, fee: 0 });
    expect(child.estimatedTotal).toBe(itemsTotal);
  });
});

describe('the address of a delivery order', () => {
  it('is required', async () => {
    for (const address of [undefined, '', '  ', 'ab']) {
      const res = await order({ paymentMethod: 'qris', delivery: { method: 'kirim', address, latitude: -7.251, longitude: 112.751 } });
      expect(res.statusCode, `${String(address)}: ${res.body}`).toBe(400);
    }
  });
});

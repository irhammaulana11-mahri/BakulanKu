/** UMKM Laundry: service duration auto-ready estimation, piece counts, and jasa_laundry store kind. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;
type Product = { id: string; serviceDurationHours: number | null; units: { id: string }[] };
let expressWash: Product;
let regularWash: Product;

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-laundry');
  await h.t.owner.db.update(h.s.stores).set({ goodsCategory: 'jasa_laundry' }).where(eq(h.s.stores.id, A.storeId));

  const create = async (payload: object) => {
    const response = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, payload);
    expect(response.statusCode, response.body).toBe(201);
    return response.json() as Product;
  };
  expressWash = await create({
    name: 'Cuci Lipat Express',
    kind: 'timbang',
    unit: 'kg',
    price: 12000,
    serviceDurationHours: 6,
  });
  regularWash = await create({
    name: 'Cuci Setrika Reguler',
    kind: 'timbang',
    unit: 'kg',
    price: 8000,
    serviceDurationHours: 72,
  });
}, 60_000);

afterAll(() => h?.close());

describe('umkm laundry', () => {
  it('stores and updates serviceDurationHours and rejects it on ingredients', async () => {
    expect(expressWash.serviceDurationHours).toBe(6);
    expect(regularWash.serviceDurationHours).toBe(72);

    const pub = await h.request('GET', '/v1/stores/lapak-laundry/products', '');
    expect(pub.statusCode, pub.body).toBe(200);
    const pubItems = pub.json().items as { id: string; serviceDurationHours: number | null }[];
    expect(pubItems.find((p) => p.id === expressWash.id)?.serviceDurationHours).toBe(6);
    expect(pubItems.find((p) => p.id === regularWash.id)?.serviceDurationHours).toBe(72);

    const bad = await h.request('POST', `${M(A.storeId)}/products`, A.cookie, {
      name: 'Deterjen Cair',
      kind: 'kemasan',
      unit: 'liter',
      isIngredient: true,
      serviceDurationHours: 12,
    });
    expect(bad.statusCode).toBe(400);

    const patched = await h.request('PATCH', `${M(A.storeId)}/products/${expressWash.id}`, A.cookie, {
      serviceDurationHours: 12,
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect(patched.json().serviceDurationHours).toBe(12);

    const restored = await h.request('PATCH', `${M(A.storeId)}/products/${expressWash.id}`, A.cookie, {
      serviceDurationHours: 6,
    });
    expect(restored.statusCode).toBe(200);
  });

  it('auto-calculates pickupAt from longest duration and saves itemPieceCount on POS sales and open bills', async () => {
    const saleRes = await h.request('POST', `${M(A.storeId)}/pos-sales`, A.cookie, {
      items: [
        { productId: expressWash.id, unitId: expressWash.units[0]!.id, quantity: '1.5' },
        { productId: regularWash.id, unitId: regularWash.units[0]!.id, quantity: '2' },
      ],
      paymentChannel: 'tunai',
      itemPieceCount: 14,
    }, { 'idempotency-key': crypto.randomUUID() });

    expect(saleRes.statusCode, saleRes.body).toBe(201);
    const sale = saleRes.json() as { itemPieceCount: number | null; pickupAt: string | null; createdAt: string };
    expect(sale.itemPieceCount).toBe(14);
    expect(sale.pickupAt).not.toBeNull();
    const saleHours = (new Date(sale.pickupAt!).getTime() - new Date(sale.createdAt).getTime()) / 3_600_000;
    expect(saleHours).toBe(72);

    const billRes = await h.request('POST', `${M(A.storeId)}/pos-bills`, A.cookie, {
      buyerName: 'Ibu Rina',
      items: [{ productId: expressWash.id, unitId: expressWash.units[0]!.id, quantity: '2' }],
      itemPieceCount: 8,
    }, { 'idempotency-key': crypto.randomUUID() });

    expect(billRes.statusCode, billRes.body).toBe(201);
    const bill = billRes.json() as { itemPieceCount: number | null; pickupAt: string | null; createdAt: string };
    expect(bill.itemPieceCount).toBe(8);
    expect(bill.pickupAt).not.toBeNull();
    const billHours = (new Date(bill.pickupAt!).getTime() - new Date(bill.createdAt).getTime()) / 3_600_000;
    expect(billHours).toBe(6);
  });

  it('auto-populates pickupAt on online orders unless explicitly provided, and saves itemPieceCount on confirm-price', async () => {
    const autoRes = await h.request('POST', '/v1/stores/lapak-laundry/orders', '', {
      buyerName: 'Pak Andi',
      buyerPhone: '081234567890',
      items: [{ productId: regularWash.id, unitId: regularWash.units[0]!.id, quantity: '2' }],
    }, { 'idempotency-key': crypto.randomUUID() });

    expect(autoRes.statusCode, autoRes.body).toBe(201);
    const autoOrder = autoRes.json().order as { id: string; pickupAt: string | null; itemPieceCount: number | null; createdAt: string };
    expect(autoOrder.itemPieceCount).toBeNull();
    expect(autoOrder.pickupAt).not.toBeNull();
    const autoHours = (new Date(autoOrder.pickupAt!).getTime() - new Date(autoOrder.createdAt).getTime()) / 3_600_000;
    expect(autoHours).toBe(72);

    await h.confirmNumber(autoOrder.id);
    const orderDetail = await h.request('GET', `${M(A.storeId)}/orders/${autoOrder.id}`, A.cookie);
    const itemId = (orderDetail.json().items as { id: string }[])[0]!.id;

    const confirmRes = await h.request('POST', `${M(A.storeId)}/orders/${autoOrder.id}/confirm-price`, A.cookie, {
      items: [{ itemId, status: 'tersedia', finalQuantity: '2.5' }],
      itemPieceCount: 11,
    });
    expect(confirmRes.statusCode, confirmRes.body).toBe(200);
    expect(confirmRes.json().itemPieceCount).toBe(11);

    const explicitPickup = new Date(new Date(autoOrder.createdAt).getTime() + 2 * 3_600_000).toISOString();
    const manualRes = await h.request('POST', '/v1/stores/lapak-laundry/orders', '', {
      buyerName: 'Bu Sari',
      buyerPhone: '081234567891',
      pickupAt: explicitPickup,
      items: [{ productId: regularWash.id, unitId: regularWash.units[0]!.id, quantity: '1' }],
    }, { 'idempotency-key': crypto.randomUUID() });

    expect(manualRes.statusCode, manualRes.body).toBe(201);
    expect(manualRes.json().order.pickupAt).toBe(explicitPickup);
  });
});

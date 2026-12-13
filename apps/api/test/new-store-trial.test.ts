/** A new store is not vouched for yet: out of the public search and no prepayment, until one real order was handed over. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, WEB, type Harness } from './harness';

let h: Harness;

const names = async () => ((await h.app.inject({ method: 'GET', url: '/v1/search/stores' })).json().items as { slug: string }[]).map((i) => i.slug);
const profile = async (slug: string) => (await h.app.inject({ method: 'GET', url: `/v1/stores/${slug}` })).json();
const prepay = (slug: string) => h.app.inject({
  method: 'POST', url: `/v1/stores/${slug}/orders`, remoteAddress: '10.9.0.1',
  payload: { buyerName: 'Rina', buyerPhone: '+6281299900011', paymentMethod: 'qris', items: [{ productId: crypto.randomUUID(), unitId: crypto.randomUUID(), quantity: '1' }] },
  headers: { origin: WEB, 'idempotency-key': crypto.randomUUID() },
});
const order = async (storeId: string, phone: string, extra: object = {}) => {
  await h.t.owner.db.insert(h.s.orders).values({ storeId, buyerName: 'X', buyerPhone: phone, source: 'web', status: 'selesai', estimatedTotal: 5_000, finalTotal: 5_000,
    trackingTokenHash: crypto.randomUUID(), createdAt: new Date('2020-01-01T00:00:00Z'), ...extra });
};

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); }, 60_000);
afterAll(() => h?.close());

describe('the trial of a new store', () => {
  it('is left out of the search and takes no prepayment, but opens by its link', async () => {
    const A = await h.store('baru-a', { vouched: false });
    expect(await names()).not.toContain('baru-a');
    expect((await h.app.inject({ method: 'GET', url: '/v1/stores/baru-a' })).statusCode).toBe(200);
    expect((await profile('baru-a')).acceptsPrepay).toBe(false);
    const res = await prepay('baru-a');
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'bayar_di_muka_belum_tersedia']);
    expect(A.storeId).toBeTruthy();
  });

  it('is vouched for by one finished order of a stranger', async () => {
    const A = await h.store('baru-b', { vouched: false });
    await order(A.storeId, '+6281277770001');
    expect(await names()).toContain('baru-b');
    expect((await profile('baru-b')).acceptsPrepay).toBe(true);
  });

  it('is not vouched for by its own number, a worker’s number, a till sale, or an order that is not finished', async () => {
    const A = await h.store('baru-c', { vouched: false });
    const [row] = await h.t.owner.db.select({ phone: h.s.stores.phone }).from(h.s.stores).where(eq(h.s.stores.id, A.storeId));
    await order(A.storeId, row!.phone);
    const staff = await h.member(A.storeId, 'karyawan', {});
    await order(A.storeId, staff.user.phone);
    await order(A.storeId, '+6281277770002', { source: 'kasir' });
    await order(A.storeId, '+6281277770003', { status: 'baru', finalTotal: null });
    expect(await names()).not.toContain('baru-c');
    expect((await profile('baru-c')).acceptsPrepay).toBe(false);
  });

  it('does not borrow the trust of another store', async () => {
    const A = await h.store('baru-d', { vouched: false });
    const B = await h.store('baru-e', { vouched: false });
    await order(B.storeId, '+6281277770004');
    expect(await names()).toContain('baru-e');
    expect(await names()).not.toContain('baru-d');
    expect(A.storeId).not.toBe(B.storeId);
  });
});

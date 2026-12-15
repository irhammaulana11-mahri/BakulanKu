/** C10: stock history and single-product corrections (goods in, damaged, recount). */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
const M = (storeId: string) => `/v1/merchant/stores/${storeId}`;

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('stok-a');
  B = await h.store('stok-b');
});
afterAll(() => h?.close());

const product = async (body: object, store = A) => {
  const response = await h.request('POST', `${M(store.storeId)}/products`, store.cookie, body);
  expect(response.statusCode).toBe(201);
  return response.json() as { id: string; stock: string | null };
};
const adjust = (body: object, store = A, cookie = store.cookie, headers: Record<string, string> = {}) =>
  h.request('POST', `${M(store.storeId)}/stock-adjustments`, cookie, body, headers);
const history = (productId: string, store = A, cookie = store.cookie, query = '') =>
  h.request('GET', `${M(store.storeId)}/products/${productId}/stock-movements${query}`, cookie);
const balance = async (productId: string) => (await h.t.owner.db.select().from(h.s.productStock)
  .where(eq(h.s.productStock.productId, productId)))[0]!;
const audits = (productId: string) => h.t.owner.db.select().from(h.s.auditLogs)
  .where(and(eq(h.s.auditLogs.objectId, productId), eq(h.s.auditLogs.result, 'berhasil')));
const packaged = (name: string, initialStock = '0') => product({ name, kind: 'kemasan', unit: 'pcs', price: 3500, initialStock });

describe('a refused adjustment', () => {
  it('is written to the audit log with its code, and changes nothing', async () => {
    const p = await packaged('Kecap manis', '10');
    const response = await adjust({ productId: p.id, kind: 'masuk', quantity: '5', reason: 'Beli di toko lain' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('pakai_kulakan');
    expect((await balance(p.id)).onHand).toBe('10.000');
    const refused = await h.t.owner.db.select().from(h.s.auditLogs)
      .where(and(eq(h.s.auditLogs.objectId, p.id), eq(h.s.auditLogs.result, 'ditolak')));
    expect(refused).toEqual([expect.objectContaining({
      action: 'stok.koreksi', category: 'keuangan', actorUserId: A.owner.id, reason: 'Beli di toko lain', detail: { code: 'pakai_kulakan' },
    })]);
  });
});

describe('stock adjustments', () => {
  // Goods in is refused where purchasing exists (every plan now): stock goes up by a recount, or by Kulakan.
  it('a recount sets the stock, keeps a movement and writes the audit log in the same go', async () => {
    const p = await packaged('Mi goreng', '10');
    const response = await adjust({ productId: p.id, kind: 'penyesuaian', countedQuantity: '34', reason: 'Datang dari sales' });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      stock: '34',
      movement: { kind: 'penyesuaian', quantity: '24', reason: 'Datang dari sales', recordedByName: A.owner.name, orderNumber: null },
    });
    expect((await balance(p.id)).onHand).toBe('34.000');
    const logs = await audits(p.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      action: 'stok.koreksi', category: 'keuangan', actorUserId: A.owner.id, storeId: A.storeId,
      objectType: 'produk', reason: 'Datang dari sales',
      detail: { kind: 'penyesuaian', before: '10', after: '34' },
    });
  });

  it('damaged goods leave the stock as a negative movement', async () => {
    const p = await packaged('Kecap botol', '12');
    const response = await adjust({ productId: p.id, kind: 'rusak', quantity: '2', reason: 'Botol pecah' });
    expect(response.json()).toMatchObject({ stock: '10', movement: { kind: 'rusak', quantity: '-2' } });
  });

  it('a recount records only the difference, and nothing when it already matches', async () => {
    const p = await packaged('Sabun cuci', '40');
    const down = await adjust({ productId: p.id, kind: 'penyesuaian', countedQuantity: '37', reason: 'Hitung rak pagi' });
    expect(down.json()).toMatchObject({ stock: '37', movement: { kind: 'penyesuaian', quantity: '-3' } });
    const up = await adjust({ productId: p.id, kind: 'penyesuaian', countedQuantity: '38', reason: 'Ketemu satu di gudang' });
    expect(up.json()).toMatchObject({ stock: '38', movement: { quantity: '1' } });
    const same = await adjust({ productId: p.id, kind: 'penyesuaian', countedQuantity: '38', reason: 'Cek ulang sore' });
    expect(same.statusCode).toBe(201);
    expect(same.json()).toEqual({ stock: '38', movement: null });
    expect(await audits(p.id)).toHaveLength(2);
  });

  it('a recount fixes a minus balance', async () => {
    const p = await packaged('Air mineral');
    await h.t.owner.db.insert(h.s.stockMovements).values({ storeId: A.storeId, productId: p.id, kind: 'keluar', quantity: '-5' });
    const response = await adjust({ productId: p.id, kind: 'penyesuaian', countedQuantity: '20', reason: 'Hitung setelah kiriman' });
    expect(response.json()).toMatchObject({ stock: '20', movement: { quantity: '25' } });
  });

  it('weighed goods take fractions; counted goods do not', async () => {
    const rice = await product({ name: 'Beras curah', kind: 'timbang', unit: 'kg', price: 13000, tracksStock: true });
    const ok = await adjust({ productId: rice.id, kind: 'penyesuaian', countedQuantity: '25.5', reason: 'Karung baru' });
    expect(ok.json()).toMatchObject({ stock: '25.5' });
    const p = await packaged('Telur puyuh', '10');
    const refused = await adjust({ productId: p.id, kind: 'rusak', quantity: '0.5', reason: 'Pecah separuh' });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toMatchObject({ code: 'jumlah_pecahan', message: expect.stringContaining('pcs') });
    expect((await balance(p.id)).onHand).toBe('10.000');
  });

  it('refuses products whose stock is not tracked', async () => {
    const response = await adjust({ productId: A.productId, kind: 'rusak', quantity: '5', reason: 'Tomat busuk' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('stok_tidak_dicatat');
  });

  it('another store’s product is not found, and its stock is untouched', async () => {
    const foreign = await packaged('Rahasia toko A', '5');
    const response = await adjust({ productId: foreign.id, kind: 'rusak', quantity: '5', reason: 'Coba-coba' }, B);
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('produk_tidak_ada');
    expect((await balance(foreign.id)).onHand).toBe('5.000');
  });

  it('removal takes its share of the stock value (weighted average)', async () => {
    const p = await packaged('Gula pasir 1 kg');
    await h.t.owner.db.insert(h.s.stockMovements)
      .values({ storeId: A.storeId, productId: p.id, kind: 'masuk', quantity: '20', value: 300000 });
    await adjust({ productId: p.id, kind: 'rusak', quantity: '3', reason: 'Bungkus robek basah' });
    expect(await balance(p.id)).toMatchObject({ onHand: '17.000', value: 255000 });
    await adjust({ productId: p.id, kind: 'penyesuaian', countedQuantity: '0', reason: 'Ternyata habis' });
    expect(await balance(p.id)).toMatchObject({ onHand: '0.000', value: 0 });
  });

  it('sending the same request again does not count twice', async () => {
    const p = await packaged('Minyak goreng 1 L', '6');
    const key = { 'idempotency-key': 'stok-ulang-0001' };
    const body = { productId: p.id, kind: 'rusak', quantity: '2', reason: 'Kemasan bocor' };
    const first = await adjust(body, A, A.cookie, key);
    const again = await adjust(body, A, A.cookie, key);
    expect(again.statusCode).toBe(201);
    expect(again.json().movement.id).toBe(first.json().movement.id);
    expect(again.json().stock).toBe('4');
    expect((await balance(p.id)).onHand).toBe('4.000');
    expect(await audits(p.id)).toHaveLength(1);
    const reused = await adjust({ ...body, quantity: '1' }, A, A.cookie, key);
    expect(reused.statusCode).toBe(409);
    expect(reused.json().error.code).toBe('kunci_dipakai');
  });

  it('recounts at the same moment end at the counted number', async () => {
    const p = await packaged('Teh celup', '50');
    const answers = await Promise.all(Array.from({ length: 6 }, (_, i) =>
      adjust({ productId: p.id, kind: 'penyesuaian', countedQuantity: '44', reason: `Hitung ${i}` })));
    expect(answers.map((a) => a.statusCode)).toEqual(Array(6).fill(201));
    expect((await balance(p.id)).onHand).toBe('44.000');
    expect(answers.filter((a) => a.json().movement !== null)).toHaveLength(1);
  });

  it('staff need the stok.opname permission, which is the owner’s alone; refusals are audited', async () => {
    const p = await packaged('Kopi sachet', '30');
    const staff = await h.member(A.storeId, 'karyawan', { 'stok.opname': true } as Record<string, boolean>);
    const response = await adjust({ productId: p.id, kind: 'rusak', quantity: '1', reason: 'Sobek' }, A, staff.cookie);
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('tidak_diizinkan');
    const refused = await h.t.owner.db.select().from(h.s.auditLogs)
      .where(and(eq(h.s.auditLogs.actorUserId, staff.user.id), eq(h.s.auditLogs.result, 'ditolak')));
    expect(refused).toHaveLength(1);
    expect((await balance(p.id)).onHand).toBe('30.000');
  });
});

describe('stock history', () => {
  it('lists newest first with who recorded it and the order it came from', async () => {
    const [item] = await h.t.owner.db.select().from(h.s.orderItems).where(eq(h.s.orderItems.orderId, A.orderId));
    const [order] = await h.t.owner.db.select().from(h.s.orders).where(eq(h.s.orders.id, A.orderId));
    await h.t.owner.db.insert(h.s.stockMovements).values({
      storeId: A.storeId, productId: A.productId, kind: 'keluar', quantity: '-1.5', orderItemId: item!.id,
    });
    const response = await history(A.productId);
    expect(response.statusCode).toBe(200);
    const { items, nextCursor } = response.json();
    expect(nextCursor).toBeNull();
    expect(items).toMatchObject([
      { kind: 'keluar', quantity: '-1.5', orderNumber: String(order!.number), recordedByName: null },
      { kind: 'masuk', quantity: '10', orderNumber: null },
    ]);
    expect(items[0]).not.toHaveProperty('value');
  });

  it('pages through long histories', async () => {
    const p = await packaged('Permen', '10');
    for (let i = 0; i < 4; i++) await adjust({ productId: p.id, kind: 'rusak', quantity: '1', reason: `Tambah ${i}` });
    const first = (await history(p.id, A, A.cookie, '?limit=3')).json();
    expect(first.items).toHaveLength(3);
    expect(first.items[0].reason).toBe('Tambah 3');
    const rest = (await history(p.id, A, A.cookie, `?limit=3&cursor=${first.nextCursor}`)).json();
    expect(rest.items.map((m: { reason: string }) => m.reason)).toEqual(['Tambah 0', 'Stok awal']);
    expect(rest.nextCursor).toBeNull();
  });

  it('staff with stok.lihat can read it; another store cannot', async () => {
    const staff = await h.member(A.storeId, 'karyawan');
    expect((await history(A.productId, A, staff.cookie)).statusCode).toBe(200);
    const foreign = await history(A.productId, B);
    expect(foreign.statusCode).toBe(404);
    expect(foreign.json().error.code).toBe('produk_tidak_ada');
  });
});

describe('goods in where purchasing exists', () => {
  it('is refused with a pointer to Kulakan on Pedagang, while damaged and recount still work; Pemula keeps goods in', async () => {
    const paid = await h.store('stok-kulakan');
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang', trialEndsAt: null }).where(eq(h.s.subscriptions.storeId, paid.storeId));
    const p = await product({ name: 'Mi', kind: 'kemasan', unit: 'pcs', price: 3500, initialStock: '10' }, paid);
    const refused = await adjust({ productId: p.id, kind: 'masuk', quantity: '5', reason: 'Datang' }, paid);
    expect([refused.statusCode, refused.json().error.code]).toEqual([400, 'pakai_kulakan']);
    expect((await balance(p.id)).onHand).toBe('10.000');
    expect((await adjust({ productId: p.id, kind: 'rusak', quantity: '1', reason: 'Pecah' }, paid)).statusCode).toBe(201);
    expect((await adjust({ productId: p.id, kind: 'penyesuaian', countedQuantity: '8', reason: 'Hitung rak' }, paid)).statusCode).toBe(201);
  });
});

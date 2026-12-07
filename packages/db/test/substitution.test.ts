/** Substitutes, cost per order line and public availability (CR-01 C06). */
import { randomUUID } from 'node:crypto';
import { STOCK_RESERVING_STATUSES, ORDER_STATUSES } from '@bakulanku/shared';
import { eq, sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'ganti-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'ganti-b', market!.id);
});
afterAll(async () => t?.drop());

const run = (context: DbContext, query: SQL) =>
  withContext(t.app.db, context, async (tx) => (await tx.execute(query)).rows);
const asA = () => ({ userId: A.owner.id, storeId: A.storeId });

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};

type Item = Partial<typeof s.orderItems.$inferInsert>;
const addItem = async (orderId: string, over: Item = {}, context: DbContext = asA()) => {
  const [item] = await withContext(t.app.db, context, (tx) => tx.insert(s.orderItems).values({
    orderId, storeId: A.storeId, productId: A.productId, productName: 'Barang', unit: 'kg',
    requestedQuantity: '1', unitPrice: 10_000, estimatedSubtotal: 10_000, ...over,
  }).returning());
  return item!;
};

async function newOrder(over: Partial<typeof s.orders.$inferInsert> = {}) {
  const tokenHash = randomUUID();
  const [order] = await t.owner.db.insert(s.orders).values({
    storeId: A.storeId, buyerName: 'Rina', buyerPhone: '+6281200000999', source: 'web',
    estimatedTotal: 30_000, trackingTokenHash: tokenHash, ...over,
  }).returning();
  return { id: order!.id, tokenHash, buyer: { orderTokenHash: tokenHash } as DbContext };
}

const offer = (orderId: string, originalId: string, over: Item = {}) => addItem(orderId, {
  productName: 'Pengganti', replacesItemId: originalId, approval: 'menunggu',
  finalQuantity: '1', finalSubtotal: 12_000, unitPrice: 12_000, ...over,
});

/** An order waiting for the buyer: one normal line, plus `swaps` sold-out lines with a substitute each. */
async function waitingOrder(swaps = 1, options: { normalLine?: boolean; paymentMethod?: 'qris' } = {}) {
  const order = await newOrder({ paymentMethod: options.paymentMethod });
  if (options.normalLine ?? true) {
    await addItem(order.id, { finalQuantity: '1', finalSubtotal: 10_000 });
  }
  const originals = [];
  const substitutes = [];
  for (let i = 0; i < swaps; i++) {
    const original = await addItem(order.id, { allowSubstitute: true, status: 'diganti', finalQuantity: '0', finalSubtotal: 0 });
    originals.push(original);
    substitutes.push(await offer(order.id, original.id));
  }
  const total = ((options.normalLine ?? true) ? 10_000 : 0) + swaps * 12_000;
  await withContext(t.app.db, asA(), (tx) =>
    tx.update(s.orders).set({ status: 'konfirmasi_harga', finalTotal: total }).where(eq(s.orders.id, order.id)));
  return { ...order, originals, substitutes };
}

const answer = (context: DbContext, itemId: string, approve: boolean) =>
  run(context, sql`select jawab_pengganti(${itemId}, ${approve}) as status`);
const orderRow = async (id: string) => (await t.owner.db.select().from(s.orders).where(eq(s.orders.id, id)))[0]!;
const itemRow = async (id: string) => (await t.owner.db.select().from(s.orderItems).where(eq(s.orderItems.id, id)))[0]!;

describe('the buyer answers a substitute', () => {
  it('approved: keeps the price and moves the order on', async () => {
    const order = await waitingOrder();
    expect((await answer(order.buyer, order.substitutes[0]!.id, true))[0]!.status).toBe('bayar_saat_ambil');
    expect(await orderRow(order.id)).toMatchObject({ status: 'bayar_saat_ambil', finalTotal: 22_000 });
    expect(await itemRow(order.substitutes[0]!.id)).toMatchObject({ approval: 'disetujui', finalSubtotal: 12_000 });
  });

  it('rejected: the line counts as sold out and the total drops', async () => {
    const order = await waitingOrder(1, { paymentMethod: 'qris' });
    await answer(order.buyer, order.substitutes[0]!.id, false);
    expect(await orderRow(order.id)).toMatchObject({ status: 'menunggu_bayar', finalTotal: 10_000 });
    expect(await itemRow(order.substitutes[0]!.id)).toMatchObject({ approval: 'ditolak', status: 'habis', finalSubtotal: 0 });
    expect(await itemRow(order.originals[0]!.id)).toMatchObject({ status: 'habis', finalSubtotal: 0 });
  });

  it('waits until every substitute is answered', async () => {
    const order = await waitingOrder(2);
    await answer(order.buyer, order.substitutes[0]!.id, true);
    expect((await orderRow(order.id)).status).toBe('konfirmasi_harga');
    await answer(order.buyer, order.substitutes[1]!.id, false);
    expect(await orderRow(order.id)).toMatchObject({ status: 'bayar_saat_ambil', finalTotal: 22_000 });
  });

  it('cancels the order when nothing is left to sell', async () => {
    const order = await waitingOrder(1, { normalLine: false });
    await answer(order.buyer, order.substitutes[0]!.id, false);
    expect(await orderRow(order.id)).toMatchObject({ status: 'dibatalkan', cancelledBy: 'sistem', finalTotal: 0 });
  });

  it('works for a signed-in buyer too', async () => {
    const buyer = await createUser(t.owner.db, 'Pembeli');
    const order = await waitingOrder();
    await t.owner.db.update(s.orders).set({ buyerUserId: buyer.id }).where(eq(s.orders.id, order.id));
    await answer({ userId: buyer.id }, order.substitutes[0]!.id, true);
  });

  it('only for their own order, only once', async () => {
    const mine = await waitingOrder();
    const theirs = await waitingOrder();
    await rejects(answer(mine.buyer, theirs.substitutes[0]!.id, true), /substitute not found/);
    await rejects(answer({}, theirs.substitutes[0]!.id, true), /substitute not found/);
    await rejects(answer(asA(), theirs.substitutes[0]!.id, true), /substitute not found/);
    await rejects(answer(mine.buyer, mine.originals[0]!.id, true), /substitute not found/);
    await answer(mine.buyer, mine.substitutes[0]!.id, true);
    await rejects(answer(mine.buyer, mine.substitutes[0]!.id, false), /not waiting|already answered/);
  });

  it('not after cancelling', async () => {
    const order = await waitingOrder();
    await run(order.buyer, sql`select batalkan_pesanan_pembeli(${order.id}, 'tidak jadi')`);
    await rejects(answer(order.buyer, order.substitutes[0]!.id, true), /not waiting/);
  });

  it('fails as a whole when a line has no final price', async () => {
    const order = await waitingOrder();
    await addItem(order.id);
    await rejects(answer(order.buyer, order.substitutes[0]!.id, true), /not fully priced/);
    expect((await itemRow(order.substitutes[0]!.id)).approval).toBe('menunggu');
  });
});

describe('what staff may do with substitutes', () => {
  it('offer one only where the buyer allowed it, once per line', async () => {
    const order = await newOrder();
    const strict = await addItem(order.id);
    await rejects(offer(order.id, strict.id), /did not allow a substitute/);

    const open = await addItem(order.id, { allowSubstitute: true });
    const first = await offer(order.id, open.id);
    await rejects(offer(order.id, open.id), /item_satu_pengganti/);
    await rejects(offer(order.id, first.id), /did not allow a substitute/);
  });

  it('not for a line of another order', async () => {
    const one = await newOrder();
    const two = await newOrder();
    const line = await addItem(one.id, { allowSubstitute: true });
    await rejects(offer(two.id, line.id), /did not allow a substitute/);
  });

  it('always as an unanswered, priced offer, and only before the total is accepted', async () => {
    const order = await newOrder();
    const line = await addItem(order.id, { allowSubstitute: true });
    await rejects(offer(order.id, line.id, { approval: 'disetujui' }), /starts unanswered/);
    await rejects(offer(order.id, line.id, { finalSubtotal: null }), /needs a final quantity and price/);
    await rejects(offer(order.id, line.id, { approval: null }), /starts unanswered|pengganti_berpasangan/);
    await t.owner.db.update(s.orders).set({ status: 'disiapkan', finalTotal: 1 }).where(eq(s.orders.id, order.id));
    await rejects(offer(order.id, line.id), /can no longer be offered/);
  });

  const staffUpdate = (id: string, values: Item) => withContext(t.app.db, asA(), (tx) =>
    tx.update(s.orderItems).set(values).where(eq(s.orderItems.id, id)));

  it('never approve for the buyer or reprice an offer', async () => {
    const order = await waitingOrder();
    const id = order.substitutes[0]!.id;
    await rejects(staffUpdate(id, { approval: 'disetujui' }), /only the buyer/);
    await rejects(staffUpdate(id, { unitPrice: 20_000 }), /cannot be repriced/);
    await rejects(staffUpdate(id, { finalSubtotal: 20_000 }), /cannot be repriced/);
    await rejects(staffUpdate(id, { finalQuantity: '3' }), /cannot be repriced/);
    await rejects(staffUpdate(id, { approval: 'ditolak' }), /pengganti_ditolak_gratis/);

    await answer(order.buyer, id, true);
    await rejects(staffUpdate(id, { finalSubtotal: 20_000 }), /cannot be repriced/);
    await rejects(staffUpdate(id, { approval: 'ditolak', finalSubtotal: 0 }), /already answered/);
    await staffUpdate(id, { finalQuantity: '0', finalSubtotal: 0, status: 'habis' });
  });

  it('withdraw an unanswered offer', async () => {
    const order = await waitingOrder();
    await staffUpdate(order.substitutes[0]!.id, { approval: 'ditolak', status: 'habis', finalQuantity: '0', finalSubtotal: 0 });
  });

  it('not move the order on while an offer is unanswered', async () => {
    const order = await waitingOrder();
    await rejects(withContext(t.app.db, asA(), (tx) =>
      tx.update(s.orders).set({ status: 'bayar_saat_ambil' }).where(eq(s.orders.id, order.id))), /waiting for the buyer/);
  });

  it('not rewrite what the buyer asked for', async () => {
    const order = await newOrder();
    const line = await addItem(order.id);
    for (const values of [{ productName: 'x' }, { unit: 'dus' }, { productId: null }, { allowSubstitute: true }, { unitContent: '2' }])
      await rejects(staffUpdate(line.id, values), /permission denied/);
  });

  it('a buyer cannot add a substitute', async () => {
    const order = await newOrder();
    const line = await addItem(order.id, { allowSubstitute: true });
    await rejects(addItem(order.id, {
      replacesItemId: line.id, approval: 'menunggu', finalQuantity: '1', finalSubtotal: 1,
    }, order.buyer), /row-level security/);
  });
});

describe('sale unit on an order line', () => {
  const sack = async () => {
    const [unit] = await t.owner.db.insert(s.productUnits)
      .values({ storeId: A.storeId, productId: A.productId, name: `sak${randomUUID().slice(0, 4)}`, content: '25', price: 300_000 })
      .returning();
    return unit!;
  };

  it('copies the conversion from the unit, whatever the caller says, and keeps it', async () => {
    const unit = await sack();
    const order = await newOrder();
    const line = await addItem(order.id, { unitId: unit.id, unitContent: '1' });
    await t.owner.db.update(s.productUnits).set({ content: '20' }).where(eq(s.productUnits.id, unit.id));
    expect((await itemRow(line.id)).unitContent).toBe('25.000');
  });

  it('refuses a unit of another product', async () => {
    const [other] = await t.owner.db.insert(s.products)
      .values({ storeId: A.storeId, name: 'Lain', kind: 'satuan', unit: 'buah' }).returning();
    const unit = await sack();
    const order = await newOrder();
    await rejects(addItem(order.id, { productId: other!.id, unitId: unit.id }), /does not belong to the product/);
    await rejects(addItem(order.id, { productId: null, unitId: unit.id }), /does not belong to the product/);
  });
});

describe('cost per order line', () => {
  it('is invisible to buyers and cannot be rewritten', async () => {
    const count = sql`select count(*)::int as n from item_pesanan_modal`;
    expect((await run({ orderTokenHash: A.tokenHash }, count))[0]!.n).toBe(0);
    expect((await run({}, count))[0]!.n).toBe(0);
    expect((await run(asA(), count))[0]!.n).toBeGreaterThan(0);
    await rejects(run(asA(), sql`update item_pesanan_modal set hpp = 1`), /permission denied/);
    await rejects(run(asA(), sql`delete from item_pesanan_modal`), /permission denied/);
  });

  it('may be unknown but never negative, and stays within the store', async () => {
    const order = await newOrder();
    const line = await addItem(order.id);
    const insert = (cost: number | null, context = asA(), storeId = A.storeId) => withContext(t.app.db, context, (tx) =>
      tx.insert(s.orderItemCosts).values({ orderItemId: line.id, storeId, cost }));
    await rejects(insert(-1), /modal_tidak_negatif/);
    await rejects(insert(1, { userId: B.owner.id, storeId: B.storeId }, B.storeId), /modal_item_fk/);
    await insert(null);
  });
});

describe('auto-accept setting', () => {
  const turnOn = (userId: string) => withContext(t.app.db, { userId, storeId: A.storeId }, (tx) =>
    tx.update(s.stores).set({ autoAccept: true }).where(eq(s.stores.id, A.storeId)).returning());

  it('is off by default and only the owner can change it', async () => {
    const staff = await createUser(t.owner.db, 'Karyawan');
    await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: A.storeId, role: 'karyawan' });
    expect(await turnOn(staff.id)).toEqual([]);
    expect(await turnOn(A.owner.id)).toMatchObject([{ autoAccept: true }]);
  });
});

describe('public availability', () => {
  const available = async (storeId: string, productId: string) => {
    const rows = await run({}, sql`select u.nama, k.tersedia from ketersediaan_produk(${storeId}) k
      join produk_satuan u on u.id = k.produk_satuan_id where k.produk_id = ${productId} order by u.isi`);
    return Object.fromEntries(rows.map((r) => [r.nama as string, r.tersedia as boolean]));
  };

  async function noodles(stock: string) {
    const [product] = await t.owner.db.insert(s.products)
      .values({ storeId: A.storeId, name: 'Mi', kind: 'kemasan', unit: 'pcs', tracksStock: true }).returning();
    await t.owner.db.insert(s.productUnits)
      .values({ storeId: A.storeId, productId: product!.id, name: 'dus', content: '40', price: 100_000 });
    if (stock !== '0') {
      await t.owner.db.insert(s.stockMovements)
        .values({ storeId: A.storeId, productId: product!.id, kind: 'masuk', quantity: stock });
    }
    return product!.id;
  }

  it('answers per unit, without any numbers', async () => {
    expect(await available(A.storeId, await noodles('0'))).toEqual({ pcs: false, dus: false });
    expect(await available(A.storeId, await noodles('10'))).toEqual({ pcs: true, dus: false });
    expect(await available(A.storeId, await noodles('40'))).toEqual({ pcs: true, dus: true });
    const { rows } = await t.owner.pool.query(`select pg_get_function_result('ketersediaan_produk(uuid)'::regprocedure) as r`);
    expect(rows[0].r).toBe('TABLE(produk_id uuid, produk_satuan_id uuid, tersedia boolean)');
  });

  it.each(ORDER_STATUSES)('counts an order in status %s as reserving stock only if the shared rule says so', async (status) => {
    const productId = await noodles('40');
    const order = await newOrder();
    await addItem(order.id, { productId, unit: 'pcs', requestedQuantity: '1' });
    await t.owner.db.update(s.orders).set({ status, finalTotal: 1 }).where(eq(s.orders.id, order.id));
    const reserves = (STOCK_RESERVING_STATUSES as readonly string[]).includes(status);
    expect(await available(A.storeId, productId)).toEqual({ pcs: true, dus: !reserves });
  });

  it('follows the merchant’s own sold-out switch', async () => {
    await t.owner.db.update(s.products).set({ inStock: false }).where(eq(s.products.id, A.productId));
    expect(Object.values(await available(A.storeId, A.productId))).not.toContain(true);
    await t.owner.db.update(s.products).set({ inStock: true }).where(eq(s.products.id, A.productId));
    expect((await available(A.storeId, A.productId)).kg).toBe(true);
  });

  it('leaves out tobacco, inactive products and inactive stores', async () => {
    const [cigarettes] = await t.owner.db.insert(s.products)
      .values({ storeId: A.storeId, name: 'Kretek', kind: 'satuan', unit: 'bungkus', tobacco: true }).returning();
    expect(await available(A.storeId, cigarettes!.id)).toEqual({});
    const productId = await noodles('40');
    await t.owner.db.update(s.products).set({ isActive: false }).where(eq(s.products.id, productId));
    expect(await available(A.storeId, productId)).toEqual({});
    await t.owner.db.update(s.stores).set({ status: 'nonaktif' }).where(eq(s.stores.id, B.storeId));
    expect(await run({}, sql`select 1 from ketersediaan_produk(${B.storeId})`)).toEqual([]);
  });
});

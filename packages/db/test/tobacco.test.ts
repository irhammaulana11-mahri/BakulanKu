/** Rule 15: tobacco is sold face to face only, never per stick. Enforced by the database (CR-01 C07). */
import { randomUUID } from 'node:crypto';
import { TOBACCO_UNITS } from '@bakulanku/shared';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let tobaccoCategory: string;
let otherCategory: string;

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'rokok-a', market!.id);
  const categories = await t.owner.db.select().from(s.categories).where(eq(s.categories.storeId, A.storeId));
  tobaccoCategory = categories.find((c) => c.tobacco)!.id;
  otherCategory = categories.find((c) => c.name === 'Lainnya')!.id;
});
afterAll(async () => t?.drop());

const asA = () => ({ userId: A.owner.id, storeId: A.storeId });
const run = (context: DbContext, query: SQL) =>
  withContext(t.app.db, context, async (tx) => (await tx.execute(query)).rows);

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};

async function addProduct(over: Partial<typeof s.products.$inferInsert> = {}) {
  const [product] = await withContext(t.app.db, asA(), (tx) => tx.insert(s.products)
    .values({ storeId: A.storeId, name: 'Barang', kind: 'satuan', unit: 'bungkus', ...over }).returning());
  return product!;
}
const cigarettes = () => addProduct({ name: 'Kretek', categoryId: tobaccoCategory });
const productRow = async (id: string) => (await t.owner.db.select().from(s.products).where(eq(s.products.id, id)))[0]!;
const addUnit = (productId: string, name: string) => withContext(t.app.db, asA(), (tx) =>
  tx.insert(s.productUnits).values({ storeId: A.storeId, productId, name, content: '10', price: 100_000 }));
const updateProduct = (id: string, values: Partial<typeof s.products.$inferInsert>) =>
  withContext(t.app.db, asA(), (tx) => tx.update(s.products).set(values).where(eq(s.products.id, id)));

async function newOrder(source: 'web' | 'whatsapp' | 'kasir' = 'web') {
  const tokenHash = randomUUID();
  const [order] = await t.owner.db.insert(s.orders).values({
    storeId: A.storeId, buyerName: 'Rina', buyerPhone: '+6281200000998', source, estimatedTotal: 1, trackingTokenHash: tokenHash,
  }).returning();
  return { id: order!.id, buyer: { orderTokenHash: tokenHash } as DbContext };
}
type Item = Partial<typeof s.orderItems.$inferInsert>;
const addItem = async (orderId: string, over: Item, context: DbContext = asA()) => {
  const [item] = await withContext(t.app.db, context, (tx) => tx.insert(s.orderItems).values({
    orderId, storeId: A.storeId, productName: 'Barang', unit: 'bungkus', requestedQuantity: '1',
    unitPrice: 30_000, estimatedSubtotal: 30_000, ...over,
  }).returning());
  return item!;
};

describe('the tobacco flag', () => {
  it('follows the tobacco category, on creation and on moving in', async () => {
    expect((await cigarettes()).tobacco).toBe(true);
    const moved = await addProduct({ categoryId: otherCategory });
    expect(moved.tobacco).toBe(false);
    await updateProduct(moved.id, { categoryId: tobaccoCategory });
    expect((await productRow(moved.id)).tobacco).toBe(true);
  });

  it('stays after moving out, and cannot be switched off by anyone', async () => {
    const product = await cigarettes();
    await updateProduct(product.id, { categoryId: otherCategory });
    expect((await productRow(product.id)).tobacco).toBe(true);
    await rejects(updateProduct(product.id, { tobacco: false }), /permission denied/);
    await rejects(t.owner.pool.query(`update produk set tembakau = false where id = $1`, [product.id]), /cannot be removed/);
  });

  it('hides the product, its units and its prices from the public only', async () => {
    const product = await cigarettes();
    await t.owner.db.insert(s.dailyPrices)
      .values({ storeId: A.storeId, productId: product.id, date: '2026-12-07', price: 30_000 });
    const counts = (context: DbContext) => run(context, sql`select
      (select count(*)::int from produk where id = ${product.id}) as produk,
      (select count(*)::int from produk_satuan where produk_id = ${product.id}) as satuan,
      (select count(*)::int from harga_harian where produk_id = ${product.id}) as harga`);
    expect((await counts({}))[0]).toEqual({ produk: 0, satuan: 0, harga: 0 });
    expect((await counts(asA()))[0]).toEqual({ produk: 1, satuan: 1, harga: 1 });
  });
});

describe('selling', () => {
  it.each(['web', 'whatsapp'] as const)('is refused on a %s order, even one typed in by staff', async (source) => {
    const product = await cigarettes();
    const order = await newOrder(source);
    await rejects(addItem(order.id, { productId: product.id }), /face to face/);
  });

  it('is refused to a buyer', async () => {
    const product = await cigarettes();
    const order = await newOrder();
    await rejects(addItem(order.id, { productId: product.id }, order.buyer), /face to face/);
  });

  it('is refused as a substitute', async () => {
    const product = await cigarettes();
    const order = await newOrder();
    const line = await addItem(order.id, { productId: A.productId, unit: 'kg', allowSubstitute: true });
    await rejects(addItem(order.id, {
      productId: product.id, replacesItemId: line.id, approval: 'menunggu', finalQuantity: '1', finalSubtotal: 30_000,
    }), /face to face/);
  });

  it('is allowed at the counter, in an allowed unit only', async () => {
    const product = await cigarettes();
    const order = await newOrder('kasir');
    await addItem(order.id, { productId: product.id });
    await rejects(addItem(order.id, { productId: product.id, unit: 'batang' }), /tobacco unit/);
  });

  it('stops an open online order when its product turns out to be tobacco', async () => {
    const product = await addProduct({ categoryId: otherCategory });
    const order = await newOrder();
    await addItem(order.id, { productId: product.id });
    await updateProduct(product.id, { categoryId: tobaccoCategory });
    const move = (status: 'bayar_saat_ambil' | 'dibatalkan') => withContext(t.app.db, asA(), (tx) =>
      tx.update(s.orders).set({ status, finalTotal: 30_000 }).where(eq(s.orders.id, order.id)));
    await rejects(move('bayar_saat_ambil'), /face to face/);
    await move('dibatalkan');
  });
});

describe('units', () => {
  it('match the shared allowlist', async () => {
    expect(TOBACCO_UNITS).toEqual(['bungkus', 'slop', 'dus']);
    for (const unit of TOBACCO_UNITS) await addProduct({ categoryId: tobaccoCategory, unit });
  });

  it.each(['batang', 'btg', 'ketengan', 'pak', 'buah'])('refuses "%s" for tobacco', async (unit) => {
    await rejects(addProduct({ categoryId: tobaccoCategory, unit }), /tobacco unit/);
    const product = await cigarettes();
    await rejects(addUnit(product.id, unit), /tobacco unit/);
    await rejects(updateProduct(product.id, { unit }), /tobacco unit/);
  });

  it('keeps "batang" for other goods, until they are moved into tobacco', async () => {
    const lemongrass = await addProduct({ name: 'Serai', unit: 'ikat', categoryId: otherCategory });
    await addUnit(lemongrass.id, 'batang');
    await rejects(updateProduct(lemongrass.id, { categoryId: tobaccoCategory }), /tobacco unit/);
  });

  it('accepts the move once the other unit is switched off, and keeps it off', async () => {
    const product = await addProduct({ categoryId: otherCategory });
    await addUnit(product.id, 'batang');
    const stick = and(eq(s.productUnits.productId, product.id), eq(s.productUnits.name, 'batang'));
    await withContext(t.app.db, asA(), (tx) => tx.update(s.productUnits).set({ isActive: false }).where(stick));
    await updateProduct(product.id, { categoryId: tobaccoCategory });
    await rejects(withContext(t.app.db, asA(), (tx) =>
      tx.update(s.productUnits).set({ isActive: true }).where(stick)), /tobacco unit/);
  });
});

describe('buyer order lines', () => {
  it('must name a product, so the tobacco check cannot be skipped', async () => {
    const order = await newOrder();
    await rejects(addItem(order.id, { productName: 'Rokok' }, order.buyer), /row-level security/);
    await addItem(order.id, { productName: 'Pesanan lisan' });
  });

  it('must name a product that is on sale', async () => {
    const product = await addProduct({ isActive: false });
    const order = await newOrder();
    await rejects(addItem(order.id, { productId: product.id }, order.buyer), /row-level security/);
  });
});

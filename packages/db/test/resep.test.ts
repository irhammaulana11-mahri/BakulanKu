/** Migration 0065: ingredients and recipes: the product guards, isolation of recipes, and one outgoing movement per item and product. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};
const product = (storeId: string, values: Partial<typeof s.products.$inferInsert> = {}) =>
  t.owner.db.insert(s.products).values({ storeId, name: `Barang ${Math.random()}`, kind: 'satuan', unit: 'pcs', ...values }).returning().then((r) => r[0]!);
const ingredient = (storeId: string, values: Partial<typeof s.products.$inferInsert> = {}) =>
  product(storeId, { isIngredient: true, tracksStock: true, unit: 'kg', ...values });
const recipeRow = (storeId: string, productId: string, ingredientId: string, quantity = '0.200') =>
  t.owner.db.insert(s.recipeItems).values({ storeId, productId, ingredientId, quantity }).returning().then((r) => r[0]!);
const staff = (store: typeof A) => ({ userId: store.owner.id, storeId: store.storeId });

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'resep-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'resep-b', market!.id);
});
afterAll(async () => t?.drop());

describe('ingredient products', () => {
  it('must keep stock and may not be tobacco', async () => {
    await rejects(product(A.storeId, { isIngredient: true, tracksStock: false }), /bahan_baku_lacak_stok/);
    await rejects(ingredient(A.storeId, { tobacco: true, unit: 'bungkus' }), /bahan_baku_tembakau/);
    expect((await ingredient(A.storeId)).isIngredient).toBe(true);
  });
  it('is false for an ordinary product', async () => {
    expect((await product(A.storeId)).isIngredient).toBe(false);
  });
});

describe('recipe items', () => {
  it('links a menu to an ingredient of the same stall with a positive amount', async () => {
    const menu = await product(A.storeId);
    const rice = await ingredient(A.storeId);
    expect((await recipeRow(A.storeId, menu.id, rice.id)).quantity).toBe('0.200');
  });
  it('refuses a menu that is its own ingredient, a zero amount, and the same pair twice', async () => {
    const menu = await product(A.storeId);
    const rice = await ingredient(A.storeId);
    await rejects(recipeRow(A.storeId, rice.id, rice.id), /resep_beda_produk/);
    await rejects(recipeRow(A.storeId, menu.id, rice.id, '0'), /resep_jumlah/);
    await recipeRow(A.storeId, menu.id, rice.id);
    await rejects(recipeRow(A.storeId, menu.id, rice.id), /resep_satu_bahan/);
  });
  it("refuses a product or ingredient of another stall", async () => {
    const menuA = await product(A.storeId);
    const riceB = await ingredient(B.storeId);
    await rejects(recipeRow(A.storeId, menuA.id, riceB.id), /resep_bahan_fk/);
    const menuB = await product(B.storeId);
    const riceA = await ingredient(A.storeId);
    await rejects(recipeRow(A.storeId, menuB.id, riceA.id), /resep_produk_fk/);
  });
  it('is invisible to another stall, which cannot write it either', async () => {
    const menu = await product(A.storeId);
    const rice = await ingredient(A.storeId);
    const row = await recipeRow(A.storeId, menu.id, rice.id);
    expect(await withContext(t.app.db, staff(A), (tx) => tx.select().from(s.recipeItems).where(eq(s.recipeItems.id, row.id)))).toHaveLength(1);
    expect(await withContext(t.app.db, staff(B), (tx) => tx.select().from(s.recipeItems).where(eq(s.recipeItems.id, row.id)))).toHaveLength(0);
    await rejects(withContext(t.app.db, staff(B), (tx) => tx.insert(s.recipeItems).values({ storeId: A.storeId, productId: menu.id, ingredientId: rice.id, quantity: '1' })), /row-level security|resep/);
  });
  it('can be rewritten and removed by the stall: it is working data, not a ledger', async () => {
    const menu = await product(A.storeId);
    const rice = await ingredient(A.storeId);
    const row = await recipeRow(A.storeId, menu.id, rice.id);
    await withContext(t.app.db, staff(A), (tx) => tx.update(s.recipeItems).set({ quantity: '0.5' }).where(eq(s.recipeItems.id, row.id)));
    await withContext(t.app.db, staff(A), (tx) => tx.delete(s.recipeItems).where(eq(s.recipeItems.id, row.id)));
    expect(await t.owner.db.select().from(s.recipeItems).where(eq(s.recipeItems.id, row.id))).toHaveLength(0);
  });
  it('lets the stall change the ingredient flag of a product', async () => {
    const rice = await ingredient(A.storeId);
    await withContext(t.app.db, staff(A), (tx) => tx.update(s.products).set({ isIngredient: false }).where(eq(s.products.id, rice.id)));
    expect((await t.owner.db.select().from(s.products).where(eq(s.products.id, rice.id)))[0]!.isIngredient).toBe(false);
  });
});

describe('outgoing movements of one order line', () => {
  it('allows one per ingredient but not two for the same product', async () => {
    const [item] = await t.owner.db.select().from(s.orderItems).where(eq(s.orderItems.orderId, A.orderId));
    const rice = await ingredient(A.storeId);
    const egg = await ingredient(A.storeId, { unit: 'butir' });
    const out = (productId: string) => t.owner.db.insert(s.stockMovements)
      .values({ storeId: A.storeId, productId, kind: 'keluar', quantity: '-1', value: 0, orderItemId: item!.id });
    await out(rice.id);
    await out(egg.id);
    await rejects(out(rice.id), /mutasi_sekali_per_item/);
  });
});

/**
 * Migration 0029: the photo of a product. Staff of the store add and remove it, another store cannot touch it, and the public sees
 * it only for a product the public catalogue shows (active, not tobacco, store active).
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: Awaited<ReturnType<typeof createStoreWithData>>;
let staffA: string;

type Tx = Parameters<Parameters<typeof withContext>[2]>[0];
const asA = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: A.owner.id, storeId: A.storeId }, work);
const asB = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: B.owner.id, storeId: B.storeId }, work);
const asPublic = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, {}, work);
const causeOf = (promise: Promise<unknown>) =>
  promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const photo = (storeId: string, productId: string, over: Partial<typeof s.productPhotos.$inferInsert> = {}) =>
  ({ storeId, productId, contentType: 'image/jpeg', size: 1000, ...over });
const visible = (productId: string) => asPublic((tx) => tx.select().from(s.productPhotos).where(eq(s.productPhotos.productId, productId)));

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  A = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  B = await createStoreWithData(t.owner.db, 'toko-b', market.id);
  staffA = (await createUser(t.owner.db, 'Kasir A')).id;
  await t.owner.db.insert(s.memberships).values({ userId: staffA, storeId: A.storeId, role: 'karyawan' });
});
afterAll(async () => t?.drop());

describe('the photo of a product', () => {
  it('is added by the owner or staff of the store, one per product', async () => {
    await asA((tx) => tx.insert(s.productPhotos).values(photo(A.storeId, A.productId, { createdBy: A.owner.id })));
    expect(await causeOf(asA((tx) => tx.insert(s.productPhotos).values(photo(A.storeId, A.productId))))).toMatch(/produk_foto_satu_per_produk/);
    await asA((tx) => tx.delete(s.productPhotos).where(eq(s.productPhotos.productId, A.productId)));
    await withContext(t.app.db, { userId: staffA, storeId: A.storeId }, (tx) => tx.insert(s.productPhotos).values(photo(A.storeId, A.productId)));
    await t.owner.db.delete(s.productPhotos);
  });

  it('refuses a type, a size and a product of another store that the table does not allow', async () => {
    expect(await causeOf(asA((tx) => tx.insert(s.productPhotos).values(photo(A.storeId, A.productId, { contentType: 'image/svg+xml' }))))).toMatch(/produk_foto_tipe/);
    expect(await causeOf(asA((tx) => tx.insert(s.productPhotos).values(photo(A.storeId, A.productId, { size: 409_601 }))))).toMatch(/produk_foto_ukuran/);
    expect(await causeOf(asA((tx) => tx.insert(s.productPhotos).values(photo(A.storeId, A.productId, { size: 0 }))))).toMatch(/produk_foto_ukuran/);
    // A product of store B under store A's name: the composite key refuses it.
    expect(await causeOf(asA((tx) => tx.insert(s.productPhotos).values(photo(A.storeId, B.productId))))).toMatch(/produk_foto_produk_fk/);
  });

  it('cannot be added, removed or read as a private row by another store', async () => {
    expect(await causeOf(asB((tx) => tx.insert(s.productPhotos).values(photo(A.storeId, A.productId))))).toMatch(/row-level security|permission denied/);
    await t.owner.db.insert(s.productPhotos).values(photo(A.storeId, A.productId));
    await asB((tx) => tx.delete(s.productPhotos).where(eq(s.productPhotos.productId, A.productId)));
    expect(await t.owner.db.select().from(s.productPhotos)).toHaveLength(1);
    // Never updated: a new one is a new row.
    expect(await causeOf(asA((tx) => tx.update(s.productPhotos).set({ size: 5 })))).toMatch(/permission denied/);
  });

  it('is public for a product the catalogue shows, and for nothing else', async () => {
    expect(await visible(A.productId)).toHaveLength(1);
    await t.owner.db.update(s.products).set({ isActive: false }).where(eq(s.products.id, A.productId));
    expect(await visible(A.productId)).toHaveLength(0);
    // The staff of the store still see it.
    expect(await asA((tx) => tx.select().from(s.productPhotos))).toHaveLength(1);
    await t.owner.db.update(s.products).set({ isActive: true }).where(eq(s.products.id, A.productId));

    await t.owner.db.update(s.stores).set({ status: 'nonaktif' }).where(eq(s.stores.id, A.storeId));
    expect(await visible(A.productId)).toHaveLength(0);
    await t.owner.db.update(s.stores).set({ status: 'aktif' }).where(eq(s.stores.id, A.storeId));
    expect(await visible(A.productId)).toHaveLength(1);
  });

  it('is never public for tobacco', async () => {
    const tobacco = (await t.owner.db.select().from(s.categories).where(eq(s.categories.storeId, A.storeId))).filter((c) => c.tobacco);
    expect(tobacco.length).toBeGreaterThan(0);
    const [kretek] = await t.owner.db.insert(s.products).values({ storeId: A.storeId, name: 'Kretek', kind: 'satuan', unit: 'bungkus', categoryId: tobacco[0]!.id }).returning();
    await t.owner.db.insert(s.productPhotos).values(photo(A.storeId, kretek!.id));
    expect(await visible(kretek!.id)).toHaveLength(0);
    expect(await asA((tx) => tx.select().from(s.productPhotos).where(eq(s.productPhotos.productId, kretek!.id)))).toHaveLength(1);
  });
});

/** Stock ledger (CR-01): the balance only moves through append-only movements, and only staff see it. */
import { STOCK_MOVEMENT_KINDS } from '@bakulanku/shared';
import { sql, type SQL } from 'drizzle-orm';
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
  A = await createStoreWithData(t.owner.db, 'stok-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'stok-b', market!.id);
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

type Movement = Partial<typeof s.stockMovements.$inferInsert>;
const move = (values: Movement, context: DbContext = asA()) => withContext(t.app.db, context, (tx) =>
  tx.insert(s.stockMovements).values({ storeId: A.storeId, productId: A.productId, kind: 'masuk', quantity: '1', ...values }));

async function newProduct() {
  const [product] = await withContext(t.app.db, asA(), (tx) => tx.insert(s.products)
    .values({ storeId: A.storeId, name: 'Mi instan', kind: 'kemasan', unit: 'pcs', tracksStock: true }).returning());
  return product!.id;
}
const balance = async (productId: string) =>
  (await run(asA(), sql`select stok, nilai_stok from produk_stok where produk_id = ${productId}`))[0];
const ledger = async (productId: string) => (await run(asA(), sql`
  select coalesce(sum(jumlah), 0)::numeric(12,3) as stok, coalesce(sum(nilai), 0)::bigint as nilai_stok
  from stok_mutasi where produk_id = ${productId}`))[0];

describe('balance', () => {
  it('starts at zero for a new product', async () => {
    expect(await balance(await newProduct())).toEqual({ stok: '0.000', nilai_stok: '0' });
  });

  it('always equals the sum of its movements, and may go negative', async () => {
    const productId = await newProduct();
    await move({ productId, kind: 'masuk', quantity: '40', value: 100_000 });
    await move({ productId, kind: 'keluar', quantity: '-10', value: -25_000 });
    await move({ productId, kind: 'rusak', quantity: '-0.5', value: -1_250, reason: 'Bungkus sobek' });
    await move({ productId, kind: 'penyesuaian', quantity: '2', reason: 'Hitung ulang' });
    await move({ productId, kind: 'keluar', quantity: '-50', value: -73_750 });
    expect(await balance(productId)).toEqual({ stok: '-18.500', nilai_stok: '0' });
    expect(await balance(productId)).toEqual(await ledger(productId));
  });

  it('stays correct when movements arrive at the same time', async () => {
    const productId = await newProduct();
    await Promise.all(Array.from({ length: 8 }, () => move({ productId, quantity: '1.25', value: 500 })));
    expect(await balance(productId)).toEqual({ stok: '10.000', nilai_stok: '4000' });
  });

  it('is unchanged when the surrounding transaction fails', async () => {
    const productId = await newProduct();
    await expect(withContext(t.app.db, asA(), async (tx) => {
      await tx.insert(s.stockMovements).values({ storeId: A.storeId, productId, kind: 'masuk', quantity: '5' });
      throw new Error('boom');
    })).rejects.toThrow('boom');
    expect(await balance(productId)).toEqual({ stok: '0.000', nilai_stok: '0' });
    expect(await ledger(productId)).toEqual({ stok: '0.000', nilai_stok: '0' });
  });

  it('cannot be written by the app, only the minimum can', async () => {
    const productId = await newProduct();
    for (const statement of [
      sql`update produk_stok set stok = 99 where produk_id = ${productId}`,
      sql`update produk_stok set nilai_stok = 99 where produk_id = ${productId}`,
      sql`delete from produk_stok where produk_id = ${productId}`,
      sql`insert into produk_stok (produk_id, toko_id, stok) values (${productId}, ${A.storeId}, 99)`,
    ]) await rejects(run(asA(), statement), /permission denied/);

    await run(asA(), sql`update produk_stok set stok_minimum = 5 where produk_id = ${productId}`);
    await rejects(run(asA(), sql`update produk_stok set stok_minimum = -1 where produk_id = ${productId}`), /stok_minimum_wajar/);
  });
});

describe('movement rules', () => {
  it('knows the same kinds as the shared package', async () => {
    const { rows } = await t.owner.pool.query(`select unnest(enum_range(null::jenis_mutasi_stok))::text as kind`);
    expect(rows.map((row) => row.kind)).toEqual([...STOCK_MOVEMENT_KINDS]);
  });

  it.each([
    ['masuk', '-1', 0], ['keluar', '1', 0], ['rusak', '1', 0], ['penyesuaian', '0', 0],
    ['masuk', '1', -5], ['keluar', '-1', 5],
  ] as const)('refuses %s with quantity %s and value %i', async (kind, quantity, value) => {
    await rejects(move({ kind, quantity, value, reason: 'tes' }), /mutasi_arah/);
  });

  it.each(['penyesuaian', 'rusak'] as const)('requires a reason for %s', async (kind) => {
    for (const reason of [undefined, '  ']) await rejects(move({ kind, quantity: '-1', reason }), /mutasi_beralasan/);
  });

  it('takes an order line out of stock only once, but allows returning it', async () => {
    const [item] = await t.owner.db.select().from(s.orderItems).limit(1);
    const values = { storeId: item!.storeId, productId: item!.productId!, orderItemId: item!.id };
    const staff = { userId: A.owner.id, storeId: A.storeId };
    await move({ ...values, kind: 'keluar', quantity: '-1' }, staff);
    await rejects(move({ ...values, kind: 'keluar', quantity: '-1' }, staff), /mutasi_sekali_per_item/);
    await move({ ...values, kind: 'masuk', quantity: '1' }, staff);
  });

  it('does not apply the same request twice', async () => {
    await move({ idempotencyKey: 'koreksi-1' });
    await rejects(move({ idempotencyKey: 'koreksi-1' }), /mutasi_idempotensi/);
  });
});

describe('access', () => {
  const count = async (context: DbContext, table: string, storeId: string) =>
    (await run(context, sql`select count(*)::int as n from ${sql.identifier(table)} where toko_id = ${storeId}`))[0]!.n;

  it.each(['produk_stok', 'stok_mutasi'])('the public and buyers cannot read %s', async (table) => {
    expect(await count({}, table, A.storeId)).toBe(0);
    expect(await count({ orderTokenHash: A.tokenHash }, table, A.storeId)).toBe(0);
    const buyer = await createUser(t.owner.db, 'Pelanggan');
    await t.owner.db.insert(s.memberships).values({ userId: buyer.id, storeId: A.storeId, role: 'pembeli' });
    expect(await count({ userId: buyer.id, storeId: A.storeId }, table, A.storeId)).toBe(0);
  });

  it('A cannot move B stock, directly or through its own store', async () => {
    const forged = { userId: A.owner.id, storeId: B.storeId };
    await rejects(move({ storeId: B.storeId, productId: B.productId }, forged), /row-level security/);
    await rejects(move({ productId: B.productId }), /mutasi_produk_fk|stock row/);
    expect(await run(forged, sql`update produk_stok set stok_minimum = 1 where toko_id = ${B.storeId} returning produk_id`))
      .toEqual([]);
  });

  it('A cannot reference an order line of B', async () => {
    const [theirs] = await t.owner.db.select().from(s.orderItems).where(sql`toko_id = ${B.storeId}`);
    await rejects(move({ kind: 'keluar', quantity: '-1', orderItemId: theirs!.id }), /mutasi_item_fk/);
  });

  it('nobody can record a movement in someone else’s name', async () => {
    await rejects(move({ recordedBy: B.owner.id }), /row-level security/);
  });
});

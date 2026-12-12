/** Categories and sale units (CR-01): visibility, tenant isolation and database invariants. */
import { DEFAULT_CATEGORIES } from '@bakulanku/shared';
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
  A = await createStoreWithData(t.owner.db, 'katalog-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'katalog-b', market!.id);
});
afterAll(async () => t?.drop());

const run = (context: DbContext, query: SQL) =>
  withContext(t.app.db, context, async (tx) => (await tx.execute(query)).rows);
const asA = () => ({ userId: A.owner.id, storeId: A.storeId });
const count = async (context: DbContext, table: string, storeId: string) =>
  (await run(context, sql`select count(*)::int as n from ${sql.identifier(table)} where toko_id = ${storeId}`))[0]!.n;

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};

const addUnit = (context: DbContext, storeId: string, productId: string, columns: Record<string, unknown> = {}) => {
  const row = { toko_id: storeId, produk_id: productId, nama: 'karung', isi: '25', harga: 300000, ...columns };
  return run(context, sql`insert into produk_satuan (${sql.join(Object.keys(row).map((k) => sql.identifier(k)), sql`, `)})
    values (${sql.join(Object.values(row).map((v) => sql`${v}`), sql`, `)})`);
};

describe('who sees categories and units', () => {
  it.each(['kategori', 'produk_satuan'])('the public reads %s of an active store', async (table) => {
    expect(await count({}, table, B.storeId)).toBeGreaterThan(0);
  });

  it('the public does not see the tobacco category, its staff does', async () => {
    const tobacco = sql`select count(*)::int as n from kategori where tembakau and toko_id = ${A.storeId}`;
    expect((await run({}, tobacco))[0]!.n).toBe(0);
    expect((await run(asA(), tobacco))[0]!.n).toBe(1);
  });

  it('hides units of inactive products and inactive units from the public', async () => {
    await addUnit(asA(), A.storeId, A.productId, { nama: 'peti', aktif: false });
    const peti = sql`select count(*)::int as n from produk_satuan where nama = 'peti'`;
    expect((await run({}, peti))[0]!.n).toBe(0);
    expect((await run(asA(), peti))[0]!.n).toBe(1);

    await t.owner.pool.query(`update produk set aktif = false where id = $1`, [A.productId]);
    expect(await count({}, 'produk_satuan', A.storeId)).toBe(0);
    await t.owner.pool.query(`update produk set aktif = true where id = $1`, [A.productId]);
  });

  it('hides everything of an inactive store from the public', async () => {
    await t.owner.pool.query(`update toko set status = 'nonaktif' where id = $1`, [B.storeId]);
    expect(await count({}, 'kategori', B.storeId)).toBe(0);
    expect(await count({}, 'produk_satuan', B.storeId)).toBe(0);
    await t.owner.pool.query(`update toko set status = 'aktif' where id = $1`, [B.storeId]);
  });
});

describe('tenant isolation', () => {
  it('A cannot add to or change B, even by claiming store B', async () => {
    const forged = { userId: A.owner.id, storeId: B.storeId };
    await rejects(addUnit(forged, B.storeId, B.productId), /row-level security/);
    await rejects(run(forged, sql`insert into kategori (toko_id, nama) values (${B.storeId}, 'Titipan')`), /row-level security/);
    expect(await run(forged, sql`update produk_satuan set harga = 1 where toko_id = ${B.storeId} returning id`)).toEqual([]);
    expect(await run(forged, sql`update kategori set nama = 'x' where toko_id = ${B.storeId} returning id`)).toEqual([]);
  });

  it('A cannot point its own rows at B data', async () => {
    await rejects(addUnit(asA(), A.storeId, B.productId), /produk_satuan_produk_fk|row-level security|base unit/);
    await rejects(run(asA(), sql`update produk set kategori_id =
      (select id from kategori where toko_id = ${B.storeId} and nama = 'Sembako & curah') where id = ${A.productId}`),
    /produk_kategori_fk/);
  });

  it('an outsider cannot write', async () => {
    const buyer = await createUser(t.owner.db, 'Pembeli');
    await rejects(addUnit({ userId: buyer.id, storeId: A.storeId }, A.storeId, A.productId), /row-level security/);
  });
});

describe('database invariants', () => {
  const newProduct = async (columns: { unit: string; kind: string; tracked?: boolean }) => (await run(asA(), sql`
    insert into produk (toko_id, nama, jenis, satuan, lacak_stok)
    values (${A.storeId}, 'Baru', ${columns.kind}, ${columns.unit}, ${columns.tracked ?? false}) returning id`))[0]!.id as string;
  const unitsOf = (productId: string) => run(asA(),
    sql`select nama, isi, dasar from produk_satuan where produk_id = ${productId} order by dasar desc, nama`);

  it('a new product gets its base unit, and renaming the base unit follows', async () => {
    const id = await newProduct({ unit: 'sachet', kind: 'kemasan', tracked: true });
    expect(await unitsOf(id)).toEqual([{ nama: 'sachet', isi: '1.000', dasar: true }]);
    await run(asA(), sql`update produk set satuan = 'pcs' where id = ${id}`);
    expect(await unitsOf(id)).toEqual([{ nama: 'pcs', isi: '1.000', dasar: true }]);
  });

  it('the base unit cannot be duplicated, renamed on its own, resized, disabled or removed', async () => {
    const id = await newProduct({ unit: 'pcs', kind: 'satuan' });
    await rejects(addUnit(asA(), A.storeId, id, { nama: 'pcs', isi: '1', dasar: true }), /produk_satuan_(satu_dasar|nama)/);
    const change = (set: SQL) => run(asA(), sql`update produk_satuan set ${set} where produk_id = ${id} and dasar`);
    await rejects(change(sql`nama = 'lain'`), /base unit/);
    await rejects(change(sql`isi = 2`), /satuan_dasar_utuh/);
    await rejects(change(sql`aktif = false`), /satuan_dasar_utuh/);
    await rejects(change(sql`dasar = false`), /permission denied/);
    await rejects(run(asA(), sql`delete from produk_satuan where produk_id = ${id}`), /permission denied/);
  });

  it('packaged goods must track stock', async () => {
    await rejects(newProduct({ unit: 'pcs', kind: 'kemasan' }), /kemasan_lacak_stok/);
  });

  it('unit names are short, trimmed and lowercase', async () => {
    for (const unit of ['Dus', ' dus', '', 'x'.repeat(21)])
      await rejects(newProduct({ unit, kind: 'satuan' }), /satuan_rapi/);
  });

  it('an extra unit needs a price, a positive size and a complete wholesale offer', async () => {
    await rejects(addUnit(asA(), A.storeId, A.productId, { harga: null }), /satuan_tambahan_berharga/);
    await rejects(addUnit(asA(), A.storeId, A.productId, { isi: '0' }), /satuan_isi_positif/);
    await rejects(addUnit(asA(), A.storeId, A.productId, { harga: 0 }), /satuan_harga_positif/);
    await rejects(addUnit(asA(), A.storeId, A.productId, { harga_grosir: 1000 }), /satuan_grosir_lengkap/);
    await rejects(addUnit(asA(), A.storeId, A.productId, { min_grosir: '5' }), /satuan_grosir_lengkap/);
    await addUnit(asA(), A.storeId, A.productId, { harga_grosir: 290000, min_grosir: '4' });
    await rejects(addUnit(asA(), A.storeId, A.productId), /produk_satuan_nama/);
  });

  it('category names are unique per store and the tobacco flag cannot be switched off', async () => {
    await rejects(run(asA(), sql`insert into kategori (toko_id, nama) values (${A.storeId}, 'SEMBAKO & CURAH')`), /kategori_nama_unik/);
    await rejects(run(asA(), sql`update kategori set tembakau = false where toko_id = ${A.storeId}`), /permission denied/);
    await run(asA(), sql`update kategori set nama = 'Kretek' where toko_id = ${A.storeId} and tembakau`);
  });

  it('the app cannot create default categories for arbitrary stores', async () => {
    await rejects(run(asA(), sql`select buat_kategori_bawaan(${B.storeId})`), /permission denied/);
  });
});

describe('merchant approval', () => {
  it('creates the default categories with only Rokok & tembakau marked as tobacco', async () => {
    const admin = await createUser(t.owner.db, 'Admin', true);
    const [row] = await t.owner.db.insert(s.merchantRegistrations).values({
      name: 'Yati', phone: '+6281377777752', storeName: 'Toko Yati', goodsCategory: 'sembako',
      marketId: (await t.owner.db.select().from(s.markets))[0]!.id, status: 'menunggu_verifikasi',
    }).returning();
    const storeId = (await run({ userId: admin.id }, sql`select setujui_pendaftaran(${row!.id}, 'toko-yati') as id`))[0]!.id;
    const created = (await t.owner.pool.query(
      `select nama, tembakau from kategori where toko_id = $1 order by urutan`, [storeId])).rows;
    expect(created).toEqual(DEFAULT_CATEGORIES.map((c) => ({ nama: c.name, tembakau: c.tobacco })));
    expect(DEFAULT_CATEGORIES.filter((c) => c.tobacco).map((c) => c.name)).toEqual(['Rokok & tembakau']);
  });
});

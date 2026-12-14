/** Feature 6 schema (migration 0020): further stalls share the main stall's plan; counts, owners and employees are held by the database. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let marketId: string;
let n = 0;

beforeAll(async () => {
  t = await createTestDatabase();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
});
afterAll(async () => t?.drop());

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};
const main = async (plan: 'pemula' | 'pedagang' | 'juragan' = 'juragan') => {
  const store = await createStoreWithData(t.owner.db, `lapak-${++n}`, marketId);
  await t.owner.db.insert(s.subscriptions).values({ storeId: store.storeId, plan }).onConflictDoUpdate({ target: s.subscriptions.storeId, set: { plan } });
  return store;
};
const child = (parentId: string) => t.owner.db.insert(s.stores)
  .values({ slug: `anak-${++n}`, name: `Lapak tambahan ${n}`, marketId, goodsCategory: 'sembako', phone: '+6281200000000', parentId }).returning().then((r) => r[0]!);
const asUser = (userId: string): DbContext => ({ userId });
const plan = (userId: string, storeId: string) => withContext(t.app.db, asUser(userId), (tx) =>
  tx.execute(sql`select * from paket_toko(${storeId}::uuid)`).then((r) => r.rows as { paket: string; induk_id: string | null }[]));

describe('further stalls', () => {
  it('point at a main stall, one level only, and never at themselves', async () => {
    const A = await main();
    const one = await child(A.storeId);
    await rejects(child(one.id), /only belong to a main stall/);
    await rejects(t.owner.db.execute(sql`update toko set induk_id = id where id = ${A.storeId}`), /toko_induk_bukan_diri|cannot be changed/);
  });

  it('are at most two per main stall, even when created at the same moment', async () => {
    const A = await main();
    await child(A.storeId);
    const results = await Promise.allSettled([child(A.storeId), child(A.storeId)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    await rejects(child(A.storeId), /at most 2 further stalls/);
  });

  it('keep their main stall for good', async () => {
    const A = await main();
    const B = await main();
    const one = await child(A.storeId);
    await rejects(t.owner.db.execute(sql`update toko set induk_id = ${B.storeId} where id = ${one.id}`), /cannot be changed/);
    await rejects(t.owner.db.execute(sql`update toko set induk_id = ${A.storeId} where id = ${B.storeId}`), /cannot be changed/);
  });
});

describe('the plan of a stall', () => {
  it('is the main stall\'s, also for an employee of a further stall who has no access to the main one', async () => {
    const A = await main('juragan');
    const one = await child(A.storeId);
    const worker = await createUser(t.owner.db, 'Karyawan');
    await t.owner.db.insert(s.memberships).values({ userId: worker.id, storeId: one.id, role: 'karyawan' });
    expect(await plan(worker.id, one.id)).toEqual([expect.objectContaining({ paket: 'juragan', induk_id: A.storeId })]);
    expect(await plan(A.owner.id, A.storeId)).toEqual([expect.objectContaining({ paket: 'juragan', induk_id: null })]);
  });

  it('is shown only to people of that stall (or an admin)', async () => {
    const A = await main();
    const B = await main();
    expect(await plan(B.owner.id, A.storeId)).toEqual([]);
    const admin = await createUser(t.owner.db, 'Admin', true);
    expect(await plan(admin.id, A.storeId)).toHaveLength(1);
  });
});

describe('adding a stall', () => {
  const add = (who: string, parentId: string) => withContext(t.app.db, asUser(who), (tx) => tx.execute(sql`
    select buat_lapak_tambahan(${parentId}::uuid, ${`baru-${++n}`}, ${`Lapak dua ${n}`}, ${marketId}::uuid, 'B-12', 'sembako', '+6281211112222') as id`)
    .then((r) => (r.rows[0] as { id: string }).id));

  it('is done by the owner of the main stall: the stall, the ownership, the default categories and an audit row come together', async () => {
    const A = await main();
    const id = await add(A.owner.id, A.storeId);
    const [stall] = await t.owner.db.select().from(s.stores).where(eq(s.stores.id, id));
    expect(stall).toMatchObject({ parentId: A.storeId, name: expect.stringMatching(/^Lapak dua \d+$/), stall: 'B-12' });
    const members = await t.owner.db.select().from(s.memberships).where(eq(s.memberships.storeId, id));
    expect(members).toEqual([expect.objectContaining({ userId: A.owner.id, role: 'pemilik' })]);
    expect((await t.owner.db.select().from(s.categories).where(eq(s.categories.storeId, id))).length).toBeGreaterThan(0);
    const audit = await t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.objectId, id));
    expect(audit).toEqual([expect.objectContaining({ action: 'lapak.tambah', result: 'berhasil', storeId: A.storeId })]);
  });

  it('is refused for an employee, for someone from another stall, and past the third stall', async () => {
    const A = await main();
    const B = await main();
    const worker = await createUser(t.owner.db, 'Karyawan');
    await t.owner.db.insert(s.memberships).values({ userId: worker.id, storeId: A.storeId, role: 'karyawan' });
    await rejects(add(worker.id, A.storeId), /only the owner/);
    await rejects(add(B.owner.id, A.storeId), /only the owner/);
    await add(A.owner.id, A.storeId);
    await add(A.owner.id, A.storeId);
    await rejects(add(A.owner.id, A.storeId), /at most 2 further stalls/);
  });
});

describe('further stalls and an inactive or foreign setting', () => {
  it('a buyer account of the stall does not see its plan', async () => {
    const A = await main();
    const buyer = await createUser(t.owner.db, 'Pembeli');
    await t.owner.db.insert(s.memberships).values({ userId: buyer.id, storeId: A.storeId, role: 'pembeli' });
    expect(await plan(buyer.id, A.storeId)).toEqual([]);
  });

  it('cannot be added under an inactive main stall, and takes no orders when the main stall is inactive', async () => {
    const A = await main();
    const one = await child(A.storeId);
    await t.owner.db.update(s.stores).set({ status: 'nonaktif' }).where(eq(s.stores.id, A.storeId));
    await rejects(withContext(t.app.db, asUser(A.owner.id), (tx) => tx.execute(sql`
      select buat_lapak_tambahan(${A.storeId}::uuid, ${`x-${++n}`}, ${`Lapak x ${n}`}, ${marketId}::uuid, null, 'sembako', '+6281211112222')`)), /must be active/);
    const ok = await t.app.pool.query<{ ok: boolean }>('select toko_bisa_terima_pesanan($1, now(), 0, null, 100) as ok', [one.id]);
    expect(ok.rows[0]!.ok).toBe(false);
  });

  it('a stall added takes the main stall\'s time zone', async () => {
    const A = await main();
    await t.owner.db.update(s.stores).set({ timezone: 'Asia/Makassar' }).where(eq(s.stores.id, A.storeId));
    const id = await withContext(t.app.db, asUser(A.owner.id), (tx) => tx.execute(sql`
      select buat_lapak_tambahan(${A.storeId}::uuid, ${`tz-${++n}`}, ${`Lapak tz ${n}`}, ${marketId}::uuid, null, 'sembako', '+6281211112222') as id`).then((r) => (r.rows[0] as { id: string }).id));
    expect((await t.owner.db.select().from(s.stores).where(eq(s.stores.id, id)))[0]!.timezone).toBe('Asia/Makassar');
  });
});

describe('employees', () => {
  it('work in one stall only, while an owner may hold several', async () => {
    const A = await main();
    const B = await main();
    const worker = await createUser(t.owner.db, 'Karyawan');
    await t.owner.db.insert(s.memberships).values({ userId: worker.id, storeId: A.storeId, role: 'karyawan' });
    await rejects(t.owner.db.insert(s.memberships).values({ userId: worker.id, storeId: B.storeId, role: 'karyawan' }), /anggota_karyawan_satu/);
    await t.owner.db.insert(s.memberships).values({ userId: A.owner.id, storeId: B.storeId, role: 'pemilik' });
  });
});

describe('the order quota', () => {
  const canTake = (storeId: string) => t.app.pool.query<{ ok: boolean }>(
    'select toko_bisa_terima_pesanan($1, now(), 0, null, 100) as ok', [storeId]).then((r) => r.rows[0]!.ok);

  it('follows the main stall, and a further stall takes no orders once the main stall is not on Juragan', async () => {
    const A = await main('juragan');
    const one = await child(A.storeId);
    expect(await canTake(one.id)).toBe(true);
    await t.owner.db.update(s.subscriptions).set({ plan: 'pedagang' }).where(eq(s.subscriptions.storeId, A.storeId));
    expect(await canTake(one.id)).toBe(false);
    expect(await canTake(A.storeId)).toBe(true);
  });
});

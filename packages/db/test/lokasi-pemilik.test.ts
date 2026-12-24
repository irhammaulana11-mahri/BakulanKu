/** Migration 0060: the owner of a main stall adds a location that is not listed, once per name and city, with a limit. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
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

const causeOf = (promise: Promise<unknown>) => promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const main = () => createStoreWithData(t.owner.db, `lokasi-${++n}`, marketId);
const add = (userId: string, storeId: string, name: string, city: string) =>
  withContext(t.app.db, { userId }, (tx) => tx.execute(sql`select cari_atau_buat_lokasi_pemilik(${storeId}::uuid, ${name}, ${city}) as id`))
    .then((r) => (r.rows[0] as { id: string | null }).id);
const named = async (name: string) => (await t.owner.db.select().from(s.markets)).filter((m) => m.name === name);

describe('adding a location as an owner', () => {
  it('makes the location, trims the spaces, and audits it', async () => {
    const A = await main();
    const id = await add(A.owner.id, A.storeId, '  Pasar   Baru  Sari ', ' Kraksaan ');
    const [row] = await t.owner.db.select().from(s.markets).where(eq(s.markets.id, id!));
    expect(row).toMatchObject({ name: 'Pasar Baru Sari', city: 'Kraksaan' });
    const audit = await t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.objectId, id!));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'pasar.dibuat', actorUserId: A.owner.id, storeId: A.storeId });
  });

  it('reuses a location with the same name and city however it is typed, and audits nothing the second time', async () => {
    const A = await main();
    const first = await add(A.owner.id, A.storeId, 'Ruko Mawar', 'Probolinggo');
    const again = await add(A.owner.id, A.storeId, ' ruko  MAWAR ', 'probolinggo');
    expect(again).toBe(first);
    expect(await named('Ruko Mawar')).toHaveLength(1);
    const audit = await t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.objectId, first!));
    expect(audit).toHaveLength(1);
  });

  it('is for the owner of an active main stall only', async () => {
    const A = await main();
    const B = await main();
    const outsider = await createUser(t.owner.db, 'Orang lain');
    expect(await causeOf(add(outsider.id, A.storeId, 'Lokasi X', 'Kota'))).toMatch(/only the owner/);
    expect(await causeOf(add(B.owner.id, A.storeId, 'Lokasi Y', 'Kota'))).toMatch(/only the owner/);
    expect(await named('Lokasi X')).toHaveLength(0);
    await t.owner.db.update(s.stores).set({ status: 'nonaktif' }).where(eq(s.stores.id, A.storeId));
    expect(await causeOf(add(A.owner.id, A.storeId, 'Lokasi Z', 'Kota'))).toMatch(/only the owner/);
  });

  it('wants a name and a city of 2 to 80 characters', async () => {
    const A = await main();
    expect(await causeOf(add(A.owner.id, A.storeId, 'A', 'Kota'))).toMatch(/2 to 80/);
    expect(await causeOf(add(A.owner.id, A.storeId, 'Lokasi Panjang', 'x'.repeat(81)))).toMatch(/2 to 80/);
  });

  it('makes at most five new locations per owner, and still reuses a listed one after that', async () => {
    const A = await main();
    for (let i = 1; i <= 5; i += 1) expect(await add(A.owner.id, A.storeId, `Batas ${i}`, 'Kota')).not.toBeNull();
    expect(await add(A.owner.id, A.storeId, 'Batas 6', 'Kota')).toBeNull();
    expect(await named('Batas 6')).toHaveLength(0);
    expect(await add(A.owner.id, A.storeId, 'batas 1', 'kota')).not.toBeNull();
  });
});

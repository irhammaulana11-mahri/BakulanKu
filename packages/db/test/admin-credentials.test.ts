/** Migration 0022: platform admin credentials. Closed to the application role; two functions do the work. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../src/schema';
import { createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let adminId: string;
let plainId: string;
const NOW = '2026-12-10T03:00:00.000Z';
const at = (minutes: number) => new Date(new Date(NOW).getTime() + minutes * 60_000).toISOString();
const rowOf = async () => (await t.owner.db.select().from(s.adminCredentials).where(eq(s.adminCredentials.userId, adminId)))[0]!;
const lookup = async (email: string) => (await t.app.db.execute(sql`select * from admin_ambil_kredensial(${email})`)).rows;
const record = async (ok: boolean, when: string) =>
  (await t.app.db.execute(sql`select admin_catat_login(${adminId}, ${ok}, ${when}::timestamptz) as kunci`)).rows[0]!.kunci as string | null;

beforeAll(async () => {
  t = await createTestDatabase();
  adminId = (await createUser(t.owner.db, 'Admin')).id;
  plainId = (await createUser(t.owner.db, 'Biasa')).id;
  await t.owner.db.update(s.users).set({ isPlatformAdmin: true }).where(eq(s.users.id, adminId));
  await t.owner.db.insert(s.adminCredentials).values({ userId: adminId, email: 'admin@contoh.id', passwordHash: 'scrypt$x' });
  await t.owner.db.insert(s.adminCredentials).values({ userId: plainId, email: 'biasa@contoh.id', passwordHash: 'scrypt$y' });
});
afterAll(() => t?.drop());

describe('closed to the application role', () => {
  it('cannot read or write the table itself', async () => {
    await expect(t.app.db.select().from(s.adminCredentials)).rejects.toThrow();
    await expect(t.app.db.update(s.adminCredentials).set({ failedStreak: 0 })).rejects.toThrow();
    await expect(t.app.db.insert(s.adminCredentials).values({ userId: plainId, email: 'x@y.id', passwordHash: 'h' })).rejects.toThrow();
  });
  it('only accepts a lower-case e-mail', async () => {
    const other = await createUser(t.owner.db, 'Lain');
    await expect(t.owner.db.insert(s.adminCredentials).values({ userId: other.id, email: 'Besar@Contoh.id', passwordHash: 'h' })).rejects.toThrow();
  });
});

describe('admin_ambil_kredensial', () => {
  it('finds an admin by e-mail in any letter case, and never a user who is not an admin', async () => {
    expect(await lookup('Admin@Contoh.ID')).toMatchObject([{ user_id: adminId, hash_sandi: 'scrypt$x' }]);
    expect(await lookup('biasa@contoh.id')).toEqual([]);
    expect(await lookup('tidak-ada@contoh.id')).toEqual([]);
  });
});

describe('admin_catat_login', () => {
  it('while locked, nothing changes: a failure does not extend the lock and a success does not open it', async () => {
    await t.owner.db.update(s.adminCredentials).set({ failedStreak: 0, lockedUntil: new Date(at(10)) }).where(eq(s.adminCredentials.userId, adminId));
    expect(new Date((await record(false, NOW))!).toISOString()).toBe(at(10));
    expect(new Date((await record(true, NOW))!).toISOString()).toBe(at(10));
    expect(await rowOf()).toMatchObject({ failedStreak: 0 });
    expect((await rowOf()).lockedUntil!.toISOString()).toBe(at(10));
  });
  it('after the lock has passed, a failure counts from one again and no old lock is returned', async () => {
    await t.owner.db.update(s.adminCredentials).set({ failedStreak: 0, lockedUntil: new Date(at(-1)) }).where(eq(s.adminCredentials.userId, adminId));
    expect(await record(false, NOW)).toBeNull();
    expect(await rowOf()).toMatchObject({ failedStreak: 1, lockedUntil: null });
    await t.owner.db.update(s.adminCredentials).set({ failedStreak: 0 }).where(eq(s.adminCredentials.userId, adminId));
  });
  it('locks for 15 minutes on the fifth failure in a row and starts counting again', async () => {
    for (let i = 0; i < 4; i += 1) expect(await record(false, NOW)).toBeNull();
    expect((await rowOf()).failedStreak).toBe(4);
    const lock = await record(false, NOW);
    expect(new Date(lock!).toISOString()).toBe(at(15));
    expect((await rowOf()).failedStreak).toBe(0);
  });
  it('a success clears the count', async () => {
    await t.owner.db.update(s.adminCredentials).set({ failedStreak: 0, lockedUntil: null }).where(eq(s.adminCredentials.userId, adminId));
    await record(false, NOW);
    expect(await record(true, NOW)).toBeNull();
    expect(await rowOf()).toMatchObject({ failedStreak: 0, lockedUntil: null });
  });
});

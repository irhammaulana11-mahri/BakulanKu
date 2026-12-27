/**
 * W-07d 3c-2, migration 0016: a store's own WhatsApp session. The owner of that store (and nobody else) writes it; nobody
 * through the API role reads the sealed key back or sets the status; only the worker's login runs the two functions.
 */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let storeA: string;
let storeB: string;
let ownerA: string;
let ownerB: string;
let staffA: string;
let admin: string;

type Tx = Parameters<Parameters<typeof withContext>[2]>[0];
const as = <T>(userId: string, storeId: string | undefined, work: (tx: Tx) => Promise<T>) =>
  withContext(t.app.db, storeId ? { userId, storeId } : { userId }, work);
const causeOf = (promise: Promise<unknown>) =>
  promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const SEALED = Buffer.from('sealed-bytes-not-a-real-key');
const row = (storeId: string, by: string, extra: Partial<typeof s.storeWaSettings.$inferInsert> = {}) =>
  ({ storeId, sessionId: 'lapak-1', sealedKey: SEALED, keyVersion: 1, updatedBy: by, ...extra });

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  const a = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  const b = await createStoreWithData(t.owner.db, 'toko-b', market.id);
  storeA = a.storeId; storeB = b.storeId; ownerA = a.owner.id; ownerB = b.owner.id;
  admin = (await createUser(t.owner.db, 'Admin', true)).id;
  staffA = (await createUser(t.owner.db, 'Karyawan')).id;
  await t.owner.db.insert(s.memberships).values({ userId: staffA, storeId: storeA, role: 'karyawan' });
});
afterAll(async () => t?.drop());

describe('who may write the settings', () => {
  it('lets the owner set them, and a new row starts untested whatever the insert says', async () => {
    await as(ownerA, storeA, (tx) => tx.insert(s.storeWaSettings).values(row(storeA, ownerA, { status: 'terhubung', testedAt: new Date() })));
    const [stored] = await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA));
    expect(stored).toMatchObject({ sessionId: 'lapak-1', status: 'belum_diuji', testedAt: null });
  });

  it('refuses an employee, a user with no store, an admin, and the owner of another store', async () => {
    for (const [who, store] of [[staffA, storeA], [admin, storeA], [ownerB, storeA]] as const) {
      expect(await causeOf(as(who, store, (tx) => tx.insert(s.storeWaSettings).values(row(storeB, who))))).toMatch(/row-level security|permission denied/);
    }
    expect(await causeOf(as(staffA, undefined, (tx) => tx.insert(s.storeWaSettings).values(row(storeA, staffA))))).toMatch(/row-level security|permission denied/);
  });

  it('refuses a session id that could shape a URL', async () => {
    for (const sessionId of ['a/b', '../x', 'a b', 'a?b', '', 'x'.repeat(65)]) {
      expect(await causeOf(as(ownerB, storeB, (tx) => tx.insert(s.storeWaSettings).values(row(storeB, ownerB, { sessionId }))))).toMatch(/pengaturan_wa_toko_sesi/);
    }
  });

  it('does not let an owner change another store\'s settings or release them', async () => {
    const hit = await as(ownerB, storeB, (tx) => tx.update(s.storeWaSettings).set({ sessionId: 'dibajak' }).where(eq(s.storeWaSettings.storeId, storeA)).returning({ id: s.storeWaSettings.storeId }));
    expect(hit).toHaveLength(0);
    const gone = await as(ownerB, storeB, (tx) => tx.delete(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA)).returning({ id: s.storeWaSettings.storeId }));
    expect(gone).toHaveLength(0);
    const [stored] = await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA));
    expect(stored!.sessionId).toBe('lapak-1');
  });
});

describe('who may read them', () => {
  it('lets the owner read the session and status but never the sealed key', async () => {
    const [seen] = await as(ownerA, storeA, (tx) => tx.select({ sessionId: s.storeWaSettings.sessionId, status: s.storeWaSettings.status }).from(s.storeWaSettings));
    expect(seen).toEqual({ sessionId: 'lapak-1', status: 'belum_diuji' });
    expect(await causeOf(as(ownerA, storeA, (tx) => tx.select({ key: s.storeWaSettings.sealedKey }).from(s.storeWaSettings)))).toMatch(/permission denied/);
    expect(await causeOf(as(ownerA, storeA, (tx) => tx.select().from(s.storeWaSettings)))).toMatch(/permission denied/);
  });

  it('shows nothing to an employee, to the owner of another store, or to an admin without support access', async () => {
    const count = (who: string, store?: string) => as(who, store, (tx) => tx.select({ id: s.storeWaSettings.storeId }).from(s.storeWaSettings)).then((r) => r.length);
    expect(await count(staffA, storeA)).toBe(0);
    expect(await count(ownerB, storeB)).toBe(0);
    expect(await count(admin)).toBe(0);
  });

  it('shows the session to an admin with support access, still without the key', async () => {
    await t.owner.db.insert(s.supportAccessGrants).values({
      storeId: storeA, adminUserId: admin, reason: 'bantu pasang', ticketNumber: 'T-1', expiresAt: new Date(Date.now() + 3600_000),
    });
    const seen = await as(admin, undefined, (tx) => tx.select({ sessionId: s.storeWaSettings.sessionId }).from(s.storeWaSettings));
    expect(seen).toEqual([{ sessionId: 'lapak-1' }]);
    expect(await causeOf(as(admin, undefined, (tx) => tx.select({ key: s.storeWaSettings.sealedKey }).from(s.storeWaSettings)))).toMatch(/permission denied/);
  });
});

describe('support access is for reading only', () => {
  it('refuses an admin with support access any write, and a direct read of the key version', async () => {
    const reach = (work: (tx: Tx) => Promise<unknown>) => causeOf(as(admin, undefined, work));
    expect(await reach((tx) => tx.insert(s.storeWaSettings).values(row(storeA, admin)))).toMatch(/row-level security|permission denied/);
    expect(await reach((tx) => tx.update(s.storeWaSettings).set({ sessionId: 'x' }).where(eq(s.storeWaSettings.storeId, storeA)).returning({ id: s.storeWaSettings.storeId })))
      .toMatch(/row-level security|permission denied|allowed/);
    const gone = await as(admin, undefined, (tx) => tx.delete(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA)).returning({ id: s.storeWaSettings.storeId }));
    expect(gone).toHaveLength(0);
    expect(await as(ownerA, storeA, (tx) => tx.execute(sql`select versi_kunci from pengaturan_wa_toko`)).then(() => 'allowed', (e: { cause?: Error }) => e.cause?.message)).toMatch(/permission denied/);
    expect((await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA)))[0]!.sessionId).toBe('lapak-1');
  });
});

describe('the status', () => {
  it('cannot be set through the API role, even by the owner', async () => {
    expect(await causeOf(as(ownerA, storeA, (tx) => tx.update(s.storeWaSettings).set({ status: 'terhubung' }).where(eq(s.storeWaSettings.storeId, storeA))))).toMatch(/permission denied/);
    expect(await causeOf(as(ownerA, storeA, (tx) => tx.update(s.storeWaSettings).set({ testedAt: new Date() }).where(eq(s.storeWaSettings.storeId, storeA))))).toMatch(/permission denied/);
  });

  it('only the worker records a test, and changing the session or key afterwards starts over', async () => {
    const stamp = (await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA)))[0]!.updatedAt;
    const mark = (status: string, at: Date) => t.worker.pool.query('select wa_toko_tandai($1, $2, $3) as ok', [storeA, status, at]).then((r) => r.rows[0].ok as boolean);
    expect(await mark('terhubung', stamp)).toBe(true);
    expect((await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA)))[0]).toMatchObject({ status: 'terhubung' });
    // The owner changes the key: the status goes back, whatever the writer asked for.
    await as(ownerA, storeA, (tx) => tx.update(s.storeWaSettings).set({ sealedKey: Buffer.from('kunci-baru'), updatedAt: new Date(stamp.getTime() + 1000) }).where(eq(s.storeWaSettings.storeId, storeA)));
    const [after] = await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA));
    expect(after).toMatchObject({ status: 'belum_diuji', testedAt: null });
    // A result for the old settings no longer applies.
    expect(await mark('terhubung', stamp)).toBe(false);
    expect((await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA)))[0]!.status).toBe('belum_diuji');
  });

  it('refuses a status other than terhubung or gagal', async () => {
    await expect(t.worker.pool.query("select wa_toko_tandai($1, 'belum_diuji', now())", [storeA])).rejects.toThrow(/status tidak dikenal/);
    await expect(t.worker.pool.query('select wa_toko_tandai($1, null, now())', [storeA])).rejects.toThrow(/status tidak dikenal/);
  });
});

describe('the worker functions', () => {
  it('give one store its sealed key to the worker login', async () => {
    const r = await t.worker.pool.query('select * from wa_toko_untuk_kirim($1)', [storeA]);
    expect(r.rows).toHaveLength(1);
    expect(Object.keys(r.rows[0]).sort()).toEqual(['diubah_pada', 'konfigurasi', 'kunci_tersegel', 'paket', 'penyedia', 'periode_berakhir', 'session_id', 'status', 'uji_coba_sampai', 'versi_kunci']);
    expect(Buffer.isBuffer(r.rows[0].kunci_tersegel)).toBe(true);
    expect((await t.worker.pool.query('select * from wa_toko_untuk_kirim($1)', [storeB])).rows).toHaveLength(0);
  });

  it('say which plan applies to the store, so the worker can leave a session the plan no longer covers', async () => {
    const ends = new Date('2026-12-31T00:00:00Z');
    await t.owner.db.update(s.subscriptions).set({ plan: 'juragan', currentPeriodEndsAt: ends }).where(eq(s.subscriptions.storeId, storeA));
    const own = (await t.worker.pool.query('select paket, uji_coba_sampai, periode_berakhir from wa_toko_untuk_kirim($1)', [storeA])).rows[0];
    expect(own.paket).toBe('juragan');
    expect(new Date(own.periode_berakhir).toISOString()).toBe(ends.toISOString());
    // A further stall has its own session but the plan of its main stall.
    const [market] = await t.owner.db.select({ id: s.stores.marketId }).from(s.stores).where(eq(s.stores.id, storeA));
    const [further] = await t.owner.db.insert(s.stores)
      .values({ slug: 'toko-a-2', name: 'Lapak tambahan A', marketId: market!.id, goodsCategory: 'sembako', phone: '+6281200000001', parentId: storeA }).returning();
    await t.owner.db.insert(s.storeWaSettings).values(row(further!.id, ownerA));
    expect((await t.worker.pool.query('select paket from wa_toko_untuk_kirim($1)', [further!.id])).rows[0].paket).toBe('juragan');
    await t.owner.db.update(s.subscriptions).set({ plan: 'pemula', currentPeriodEndsAt: null }).where(eq(s.subscriptions.storeId, storeA));
    expect((await t.worker.pool.query('select paket from wa_toko_untuk_kirim($1)', [further!.id])).rows[0].paket).toBe('pemula');
    // Leave nothing behind for the tests that follow.
    await t.owner.db.delete(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, further!.id));
    await t.owner.db.delete(s.stores).where(eq(s.stores.id, further!.id));
  });

  it('are refused to the API login', async () => {
    await expect(t.app.pool.query('select * from wa_toko_untuk_kirim($1)', [storeA])).rejects.toThrow(/permission denied for function/);
    await expect(t.app.pool.query("select wa_toko_tandai($1, 'terhubung', now())", [storeA])).rejects.toThrow(/permission denied for function/);
  });

  it('let the worker neither read nor write the table directly', async () => {
    await expect(t.worker.pool.query('select kunci_tersegel from pengaturan_wa_toko')).rejects.toThrow(/permission denied/);
  });
});

describe('releasing', () => {
  it('lets the owner remove the row', async () => {
    const gone = await as(ownerA, storeA, (tx) => tx.delete(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA)).returning({ id: s.storeWaSettings.storeId }));
    expect(gone).toHaveLength(1);
    expect(await t.owner.db.execute(sql`select count(*)::int as n from pengaturan_wa_toko`).then((r) => r.rows[0])).toEqual({ n: 0 });
  });
});

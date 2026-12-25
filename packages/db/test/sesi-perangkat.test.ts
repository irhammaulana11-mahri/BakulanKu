/** Migration 0070: a session remembers which device made it and why it ended. No behaviour changes yet. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let alice: string;
let bob: string;

beforeAll(async () => {
  t = await createTestDatabase();
  alice = (await createUser(t.owner.db, 'Alice')).id;
  bob = (await createUser(t.owner.db, 'Bob')).id;
});
afterAll(async () => t?.drop());

const causeOf = (promise: Promise<unknown>) =>
  promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
let n = 0;
const make = async (userId: string, extra: Partial<typeof s.sessions.$inferInsert> = {}) => {
  const [row] = await t.owner.db.insert(s.sessions)
    .values({ userId, tokenHash: `perangkat-${++n}`, expiresAt: new Date(Date.now() + 3_600_000), policy: 'pemilik', ...extra }).returning();
  return row!;
};
const as = <T>(userId: string, work: (tx: Parameters<Parameters<typeof withContext>[2]>[0]) => Promise<T>) =>
  withContext(t.app.db, { userId }, work);

describe('sesi: device columns', () => {
  it('has the three columns, all empty for a session made the old way', async () => {
    const row = await make(alice);
    expect(row.deviceHash).toBeNull();
    expect(row.deviceLabel).toBeNull();
    expect(row.revokedReason).toBeNull();
  });

  it('stores the device it was made on', async () => {
    const row = await make(alice, { deviceHash: 'a'.repeat(64), deviceLabel: 'Chrome di Android' });
    expect(row).toMatchObject({ deviceHash: 'a'.repeat(64), deviceLabel: 'Chrome di Android' });
  });

  it('knows the reasons a session can end, and nothing else', async () => {
    for (const reason of ['keluar', 'semua_perangkat', 'perangkat_baru', 'diakhiri_pengguna', 'perubahan_sensitif'] as const) {
      const row = await make(alice, { revokedAt: new Date(), revokedReason: reason });
      expect(row.revokedReason).toBe(reason);
    }
    const bad = await causeOf(t.owner.db.execute(sql`insert into sesi (user_id, token_hash, kedaluwarsa_pada, kebijakan, dicabut_pada, dicabut_alasan)
      values (${alice}, 'perangkat-bad', now() + interval '1 hour', 'pemilik', now(), 'karena_saya_mau')`));
    expect(bad).toMatch(/sesi_dicabut_alasan/);
  });

  it('refuses a reason on a session that was not ended', async () => {
    const bad = await causeOf(t.owner.db.execute(sql`insert into sesi (user_id, token_hash, kedaluwarsa_pada, kebijakan, dicabut_alasan)
      values (${alice}, 'perangkat-orphan', now() + interval '1 hour', 'pemilik', 'keluar')`));
    expect(bad).toMatch(/sesi_alasan_ada_pencabutan/);
  });

  it('keeps a label to a size a list can show', async () => {
    const bad = await causeOf(t.owner.db.execute(sql`insert into sesi (user_id, token_hash, kedaluwarsa_pada, kebijakan, perangkat_label)
      values (${alice}, 'perangkat-long', now() + interval '1 hour', 'pemilik', ${'x'.repeat(61)})`));
    expect(bad).toMatch(/sesi_perangkat_label/);
  });
});

describe('sesi: what the app role may change about devices', () => {
  it('ends its own session and says why', async () => {
    const row = await make(alice);
    const now = new Date();
    const updated = await as(alice, (tx) => tx.update(s.sessions).set({ revokedAt: now, revokedReason: 'keluar' })
      .where(eq(s.sessions.id, row.id)).returning());
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ revokedReason: 'keluar' });
  });

  it.each([
    ['perangkat_hash', sql`update sesi set perangkat_hash = 'lain' where token_hash = 'perangkat-fixed'`],
    ['perangkat_label', sql`update sesi set perangkat_label = 'Lain' where token_hash = 'perangkat-fixed'`],
  ])('cannot rewrite %s after the session is made', async (_column, statement) => {
    await make(alice, { tokenHash: 'perangkat-fixed', deviceHash: 'x', deviceLabel: 'Chrome di Android' });
    const message = await causeOf(as(alice, (tx) => tx.execute(statement)));
    expect(message).toMatch(/permission denied/);
    await t.owner.db.delete(s.sessions).where(eq(s.sessions.tokenHash, 'perangkat-fixed'));
  });

  it('cannot see or end the session of another user', async () => {
    const row = await make(alice, { deviceLabel: 'Chrome di Android' });
    expect(await as(bob, (tx) => tx.select().from(s.sessions).where(eq(s.sessions.id, row.id)))).toEqual([]);
    const ended = await as(bob, (tx) => tx.update(s.sessions).set({ revokedAt: new Date(), revokedReason: 'diakhiri_pengguna' })
      .where(eq(s.sessions.id, row.id)).returning());
    expect(ended).toEqual([]);
  });

  it('has an index to find the sessions of one user on one device', async () => {
    const { rows } = await t.owner.db.execute<{ indexname: string }>(sql`select indexname from pg_indexes where tablename = 'sesi'`);
    expect(rows.map((r) => r.indexname)).toContain('sesi_user_perangkat_idx');
  });
});

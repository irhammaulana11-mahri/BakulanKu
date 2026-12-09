/** W-17b-1: the session table gets the columns the session policy needs. No behaviour changes yet. */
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
    .values({ userId, tokenHash: `hash-${++n}`, expiresAt: new Date(Date.now() + 3_600_000), policy: 'pembeli', ...extra }).returning();
  return row!;
};
const as = (userId: string, work: (tx: Parameters<Parameters<typeof withContext>[2]>[0]) => Promise<unknown>) =>
  withContext(t.app.db, { userId }, work);

describe('sesi: new columns', () => {
  it('refuses a session without a policy: every session carries the policy it was made under', async () => {
    const cause = await causeOf(t.owner.db.execute(sql`insert into sesi (user_id, token_hash, kedaluwarsa_pada)
      values (${alice}, 'hash-none', now() + interval '1 hour')`));
    expect(cause).toMatch(/null value in column "kebijakan"/);
  });

  it('starts activity now and without re-authentication', async () => {
    const row = await make(alice, { policy: 'pembeli' });
    expect(row.reauthAt).toBeNull();
    expect(Math.abs(row.lastActiveAt.getTime() - Date.now())).toBeLessThan(60_000);
  });

  it('knows the four policies and nothing else', async () => {
    for (const policy of ['admin', 'karyawan', 'pemilik', 'pembeli'] as const) {
      expect((await make(alice, { policy })).policy).toBe(policy);
    }
    const bad = await causeOf(t.owner.db.execute(sql`insert into sesi (user_id, token_hash, kedaluwarsa_pada, kebijakan)
      values (${alice}, 'hash-bad', now() + interval '1 hour', 'superuser')`));
    expect(bad).toMatch(/invalid input value for enum/);
  });
});

describe('sesi: what the app role may change', () => {
  it('moves the activity time and the re-authentication time of its own session', async () => {
    const row = await make(alice, { policy: 'pemilik' });
    const later = new Date(Date.now() + 5000);
    const updated = await as(alice, (tx) => tx.update(s.sessions)
      .set({ lastActiveAt: later, reauthAt: later }).where(eq(s.sessions.id, row.id)).returning()) as (typeof row)[];
    expect(updated).toHaveLength(1);
    expect(updated[0]!.lastActiveAt.getTime()).toBe(later.getTime());
    expect(updated[0]!.reauthAt!.getTime()).toBe(later.getTime());
  });

  it.each([
    ['kebijakan', sql`update sesi set kebijakan = 'pembeli' where token_hash = 'hash-fixed'`],
    ['user_id', sql`update sesi set user_id = ${'00000000-0000-4000-8000-000000000001'}::uuid where token_hash = 'hash-fixed'`],
    ['token_hash', sql`update sesi set token_hash = 'other' where token_hash = 'hash-fixed'`],
    ['dibuat_pada', sql`update sesi set dibuat_pada = now() where token_hash = 'hash-fixed'`],
  ])('cannot rewrite %s: a session keeps the policy it was made with', async (_column, statement) => {
    await make(alice, { policy: 'admin', tokenHash: 'hash-fixed' }).catch(() => undefined);
    const message = await causeOf(withContext(t.app.db, { userId: alice }, (tx) => tx.execute(statement)));
    expect(message).toMatch(/permission denied/);
    await t.owner.db.delete(s.sessions).where(eq(s.sessions.tokenHash, 'hash-fixed')).catch(() => undefined);
  });

  it('cannot touch the session of another user', async () => {
    const row = await make(bob, { policy: 'pembeli' });
    const updated = await as(alice, (tx) => tx.update(s.sessions)
      .set({ lastActiveAt: new Date(), reauthAt: new Date() }).where(eq(s.sessions.id, row.id)).returning()) as unknown[];
    expect(updated).toHaveLength(0);
    const [after] = await t.owner.db.select().from(s.sessions).where(eq(s.sessions.id, row.id));
    expect(after!.reauthAt).toBeNull();
  });

  it('can still revoke and expire its own session, as before', async () => {
    const row = await make(alice);
    const updated = await as(alice, (tx) => tx.update(s.sessions)
      .set({ revokedAt: new Date(), expiresAt: new Date() }).where(eq(s.sessions.id, row.id)).returning()) as (typeof row)[];
    expect(updated).toHaveLength(1);
    expect(updated[0]!.revokedAt).not.toBeNull();
  });

  it('cannot be moved by someone who only holds the cookie: a session-token context has no right to update', async () => {
    const row = await make(alice, { policy: 'admin', tokenHash: 'hash-cookie-only' });
    const updated = await withContext(t.app.db, { sessionTokenHash: 'hash-cookie-only' }, (tx) => tx.update(s.sessions)
      .set({ lastActiveAt: new Date(), reauthAt: new Date() }).where(eq(s.sessions.id, row.id)).returning());
    expect(updated).toHaveLength(0);
  });
});

describe('sesi: what the app role may insert', () => {
  const insert = (asUser: string, forUser: string, policy: 'admin' | 'pembeli') => withContext(t.app.db, { userId: asUser }, (tx) => tx.insert(s.sessions)
    .values({ userId: forUser, tokenHash: `hash-ins-${++n}`, expiresAt: new Date(Date.now() + 3_600_000), policy }).returning());

  it('makes a session with a policy for the user it acts as', async () => {
    const [row] = await insert(alice, alice, 'pembeli');
    expect(row!.policy).toBe('pembeli');
  });

  it('cannot make a session for another user', async () => {
    expect(await causeOf(insert(alice, bob, 'admin'))).toMatch(/row-level security/);
  });
});

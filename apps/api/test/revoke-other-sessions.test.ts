/** W-07d stage 3a-1: after a sensitive change (bank account, WhatsApp key) every other session of the user ends, in the same transaction. */
import { withContext } from '@bakulanku/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { createSession, findSession, hashSessionToken, revokeOtherSessions } from '../src/session';

const NOW = new Date('2026-12-09T05:00:00Z');
let t: TestDatabase;
let alice: string;
let bob: string;

beforeAll(async () => {
  t = await createTestDatabase();
  alice = (await createUser(t.owner.db, 'Alice')).id;
  bob = (await createUser(t.owner.db, 'Bob')).id;
});
afterAll(async () => t?.drop());

const live = async (token: string) => (await findSession(t.app.db, token, NOW)) !== null;
const revoke = (userId: string, keepToken: string, fail = false) => withContext(t.app.db, { userId }, async (tx) => {
  const count = await revokeOtherSessions(tx, userId, hashSessionToken(keepToken));
  if (fail) throw new Error('rolled back');
  return count;
});

describe('revokeOtherSessions', () => {
  it('ends the other sessions of the user, keeps the one in use, and says how many it ended', async () => {
    const keep = (await createSession(t.app.db, alice, NOW)).token;
    const other1 = (await createSession(t.app.db, alice, NOW)).token;
    const other2 = (await createSession(t.app.db, alice, NOW)).token;
    expect(await revoke(alice, keep)).toBe(2);
    expect(await live(keep)).toBe(true);
    expect(await live(other1)).toBe(false);
    expect(await live(other2)).toBe(false);
  });

  it('does not touch the sessions of anyone else', async () => {
    const mine = (await createSession(t.app.db, alice, NOW)).token;
    const hers = (await createSession(t.app.db, bob, NOW)).token;
    await revoke(alice, mine);
    expect(await live(hers)).toBe(true);
  });

  it('counts only sessions that were still alive, so a repeat ends nothing', async () => {
    const keep = (await createSession(t.app.db, alice, NOW)).token;
    await createSession(t.app.db, alice, NOW);
    await revoke(alice, keep);
    expect(await revoke(alice, keep)).toBe(0);
  });

  it('is part of the caller\'s transaction: when it rolls back, nothing was ended', async () => {
    const keep = (await createSession(t.app.db, alice, NOW)).token;
    const other = (await createSession(t.app.db, alice, NOW)).token;
    await expect(revoke(alice, keep, true)).rejects.toThrow('rolled back');
    expect(await live(other)).toBe(true);
  });

  it('keeps the audit trail of the sessions: they are marked revoked, not deleted', async () => {
    const keep = (await createSession(t.app.db, alice, NOW)).token;
    const other = (await createSession(t.app.db, alice, NOW)).token;
    await revoke(alice, keep);
    const [row] = await t.owner.db.select().from(s.sessions).where(eq(s.sessions.tokenHash, hashSessionToken(other)));
    expect(row!.revokedAt).not.toBeNull();
  });

  it('cannot reach a session of another user even if asked for it', async () => {
    const hers = (await createSession(t.app.db, bob, NOW)).token;
    const mine = (await createSession(t.app.db, alice, NOW)).token;
    // Row-level security hides Bob's sessions from Alice's context: nothing of his is revoked.
    await withContext(t.app.db, { userId: alice }, (tx) => revokeOtherSessions(tx, bob, hashSessionToken(mine)));
    expect(await live(hers)).toBe(true);
  });
});

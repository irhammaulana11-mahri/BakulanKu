/** W-07d stage 3a-1: after a sensitive change (bank account, WhatsApp key) every other session of the user ends, in the same transaction. */
import { withContext } from '@bakulanku/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { createSession, findSession, hashSessionToken, revokeOtherSessions, sessionIsLive, type Session } from '../src/session';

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
const inUse = (userId: string, token: string): Pick<Session, 'user' | 'tokenHash'> =>
  ({ user: { id: userId } as Session['user'], tokenHash: hashSessionToken(token) });
const revoke = (userId: string, keepToken: string, fail = false, context: { userId?: string } = { userId }) =>
  withContext(t.app.db, context, async (tx) => {
    const count = await revokeOtherSessions(tx, inUse(userId, keepToken), NOW);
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

  it('cannot reach a session of another user even if asked for it: nothing is ended and it says 0', async () => {
    const hers = (await createSession(t.app.db, bob, NOW)).token;
    const mine = (await createSession(t.app.db, alice, NOW)).token;
    // Row-level security hides Bob's sessions from Alice's context.
    expect(await revoke(bob, mine, false, { userId: alice })).toBe(0);
    expect(await live(hers)).toBe(true);
  });

  it('fails closed without a user in the context: nothing is ended', async () => {
    const other = (await createSession(t.app.db, alice, NOW)).token;
    const keep = (await createSession(t.app.db, alice, NOW)).token;
    expect(await revoke(alice, keep, false, {})).toBe(0);
    expect(await live(other)).toBe(true);
  });

  it('ends every live session when the one "in use" is not one of the user\'s (the caller must pass the real one)', async () => {
    const a = (await createSession(t.app.db, alice, NOW)).token;
    const b = (await createSession(t.app.db, alice, NOW)).token;
    await revoke(alice, 'not-a-session');
    expect(await live(a)).toBe(false);
    expect(await live(b)).toBe(false);
  });

  it('leaves expired sessions alone and does not count them', async () => {
    const keep = (await createSession(t.app.db, alice, NOW)).token;
    const old = (await createSession(t.app.db, alice, NOW)).token;
    await t.owner.db.update(s.sessions).set({ expiresAt: new Date(NOW.getTime() - 1000) }).where(eq(s.sessions.tokenHash, hashSessionToken(old)));
    expect(await revoke(alice, keep)).toBe(0);
    const [row] = await t.owner.db.select().from(s.sessions).where(eq(s.sessions.tokenHash, hashSessionToken(old)));
    expect(row!.revokedAt).toBeNull();
  });
});

describe('sessionIsLive (checked again inside a sensitive change)', () => {
  const check = (userId: string, token: string, now = NOW) => withContext(t.app.db, { userId }, (tx) => sessionIsLive(tx, inUse(userId, token), now));

  it('is true for a live session and false once it is revoked, expired, or not the user\'s', async () => {
    const token = (await createSession(t.app.db, alice, NOW)).token;
    expect(await check(alice, token)).toBe(true);
    expect(await check(alice, token, new Date(NOW.getTime() + 400 * 86_400_000))).toBe(false);
    expect(await check(bob, token)).toBe(false);
    await t.owner.db.update(s.sessions).set({ revokedAt: NOW }).where(eq(s.sessions.tokenHash, hashSessionToken(token)));
    expect(await check(alice, token)).toBe(false);
  });
});

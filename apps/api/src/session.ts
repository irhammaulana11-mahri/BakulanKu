/** Cookie sessions. The browser holds a random token; the database holds only its SHA-256. */
import { createHash, randomBytes } from 'node:crypto';
import { withContext, type Database, type Transaction } from '@bakulanku/db';
import { schema as s } from '@bakulanku/db';
import {
  REAUTH_WINDOW_MINUTES, SESSION_CLOCK_SKEW_SECONDS, SESSION_RULES, SESSION_TOUCH_SECONDS, policyRank, type SessionEndReason, type SessionPolicy,
} from '@bakulanku/shared';
import { and, eq, gt, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm';

/** `__Host-`: the browser only accepts it from this exact host, so another app on the same domain cannot set it. */
export const SESSION_COOKIE = '__Host-bk_session';

export const newSessionToken = () => randomBytes(32).toString('base64url');
export const hashSessionToken = (token: string) => createHash('sha256').update(token).digest('base64url');

export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim() || undefined;
  }
  return undefined;
}

/** httpOnly so scripts cannot read it; Lax so other sites cannot send it with a form post. */
export function sessionCookieHeader(token: string, maxAgeSeconds: number): string {
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}

export type SessionUser = typeof s.users.$inferSelect;
export interface Session {
  tokenHash: string;
  user: SessionUser;
  /** When this session passed the admin's second factor; null when it never did. */
  totpAt: Date | null;
  policy: SessionPolicy;
  /** For W-17d: when the user last proved themselves again for a sensitive action. */
  reauthAt: Date | null;
}

/** The strictest policy the user has right now: admin, then employee, then owner, then buyer (`docs/audit/SESSION-POLICY.md`). */
async function currentPolicy(tx: Transaction, user: SessionUser): Promise<SessionPolicy> {
  if (user.isPlatformAdmin) return 'admin';
  const roles = await tx.select({ role: s.memberships.role }).from(s.memberships).where(eq(s.memberships.userId, user.id));
  if (roles.some((row) => row.role === 'karyawan')) return 'karyawan';
  if (roles.some((row) => row.role === 'pemilik')) return 'pemilik';
  return 'pembeli';
}

/**
 * True when the person has signed in from a device before (a session that has a device record) and never from this one.
 * A person with no such session has nothing to compare with, so a first sign-in is not "new". Sessions made before devices were
 * noted carry no record and count for nothing, so the first sign-in after that change warns nobody. Ask before the new session is made.
 */
export async function isNewDevice(db: Database, userId: string, deviceHash: string): Promise<boolean> {
  return withContext(db, { userId }, async (tx) => {
    const noted = await tx.select({ hash: s.sessions.deviceHash }).from(s.sessions)
      .where(and(eq(s.sessions.userId, userId), isNotNull(s.sessions.deviceHash))).limit(1);
    if (noted.length === 0) return false;
    const same = await tx.select({ id: s.sessions.id }).from(s.sessions)
      .where(and(eq(s.sessions.userId, userId), eq(s.sessions.deviceHash, deviceHash))).limit(1);
    return same.length === 0;
  });
}

/** An admin and an employee keep one live session: signing in on another device ends the one before. */
const ONE_SESSION_POLICIES: ReadonlySet<SessionPolicy> = new Set<SessionPolicy>(['admin', 'karyawan']);

/**
 * Ends every live session of the person except `keepTokenHash` (null: keep none), with the reason that tells the old device why.
 * Runs in the caller's transaction. Sessions that already ended or expired are left as they are, with their first reason.
 */
export async function endOtherLiveSessions(
  tx: Transaction, userId: string, keepTokenHash: string | null, reason: SessionEndReason, now: Date,
): Promise<number> {
  const ended = await tx.update(s.sessions).set({ revokedAt: now, revokedReason: reason })
    .where(and(eq(s.sessions.userId, userId), keepTokenHash === null ? undefined : ne(s.sessions.tokenHash, keepTokenHash),
      isNull(s.sessions.revokedAt), gt(s.sessions.expiresAt, now)))
    .returning({ id: s.sessions.id });
  return ended.length;
}

/** After this long the reason is no longer told: a device that was replaced weeks ago just has to sign in. */
const END_REASON_HOURS = 24;

/**
 * Why the session behind this token ended, for a token that no longer opens a session. Asked only for a request that carried a
 * dead cookie; a token nobody knows and one that ended without a reason both give null, so the answer says nothing about either.
 */
export async function sessionEndReason(db: Database, token: string, now: Date = new Date()): Promise<SessionEndReason | null> {
  const tokenHash = hashSessionToken(token);
  const since = new Date(now.getTime() - END_REASON_HOURS * 3600_000);
  const [row] = await withContext(db, { sessionTokenHash: tokenHash }, (tx) => tx.select({ reason: s.sessions.revokedReason }).from(s.sessions)
    .where(and(eq(s.sessions.tokenHash, tokenHash), isNotNull(s.sessions.revokedAt), gt(s.sessions.revokedAt, since))));
  return row?.reason ?? null;
}

/**
 * `now` comes from the caller (the API's clock, a fake one in tests). The policy is the user's strictest role at this moment;
 * it is written once and never changed, and the session ends at the maximum age of that policy.
 */
export async function createSession(
  db: Database, userId: string, now: Date = new Date(), proven: { totpAt?: Date } = {}, device?: { hash: string; label: string },
):
  Promise<{ token: string; user: SessionUser; policy: SessionPolicy; maxAgeSeconds: number }> {
  const token = newSessionToken();
  return withContext(db, { userId }, async (tx) => {
    // One lock per person, taken before the policy is read: sign-ins at the same moment take turns, so the later one sees the
    // earlier one's session and its policy, even when the person's role changes in between. Released at commit.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sesi:${userId}`}))`);
    const [user] = await tx.select().from(s.users).where(eq(s.users.id, userId));
    if (!user) throw new Error('Cannot start a session for an unknown user');
    const policy = await currentPolicy(tx, user);
    const maxAgeSeconds = SESSION_RULES[policy].maxHours * 3600;
    if (ONE_SESSION_POLICIES.has(policy)) await endOtherLiveSessions(tx, userId, null, 'perangkat_baru', now);
    await tx.insert(s.sessions).values({
      userId, tokenHash: hashSessionToken(token), policy, lastActiveAt: now, ...(proven.totpAt && { totpAt: proven.totpAt }),
      ...(device && { deviceHash: device.hash, deviceLabel: device.label }),
      expiresAt: new Date(now.getTime() + maxAgeSeconds * 1000),
    });
    return { token, user, policy, maxAgeSeconds };
  });
}

/**
 * Null for a missing, unknown, revoked, expired or idle session. Also null when:
 * - the user has become stricter than the session (a buyer who was made an employee, anyone made an admin): sign in again;
 * - the recorded activity is further ahead than clock skew explains (it must not stretch the idle limit).
 * Activity is written at most once per `SESSION_TOUCH_SECONDS`.
 */
export async function findSession(db: Database, token: string, now: Date = new Date()): Promise<Session | null> {
  const tokenHash = hashSessionToken(token);
  const [session] = await withContext(db, { sessionTokenHash: tokenHash }, (tx) => tx.select().from(s.sessions)
    .where(and(eq(s.sessions.tokenHash, tokenHash), isNull(s.sessions.revokedAt), gt(s.sessions.expiresAt, now))));
  if (!session) return null;
  return withContext(db, { userId: session.userId }, async (tx) => {
    const [user] = await tx.select().from(s.users).where(eq(s.users.id, session.userId));
    if (!user) return null;
    const now_ = await currentPolicy(tx, user);
    if (policyRank(now_) < policyRank(session.policy)) return null;
    const idle = SESSION_RULES[session.policy].idleMinutes;
    if (idle !== null) {
      const sinceActive = now.getTime() - session.lastActiveAt.getTime();
      if (sinceActive < -SESSION_CLOCK_SKEW_SECONDS * 1000) return null;
      if (sinceActive >= idle * 60_000) return null;
      if (sinceActive >= SESSION_TOUCH_SECONDS * 1000) {
        await tx.update(s.sessions).set({ lastActiveAt: now })
          .where(and(eq(s.sessions.tokenHash, tokenHash), lte(s.sessions.lastActiveAt, new Date(now.getTime() - SESSION_TOUCH_SECONDS * 1000))));
      }
    }
    return { tokenHash, user, totpAt: session.totpAt, policy: session.policy, reauthAt: session.reauthAt };
  });
}

/** Opens the re-authentication window for this session only (W-17d). */
export async function markReauthenticated(db: Database, session: Session, now: Date): Promise<void> {
  await withContext(db, { userId: session.user.id }, (tx) => tx.update(s.sessions).set({ reauthAt: now })
    .where(and(eq(s.sessions.tokenHash, session.tokenHash), isNull(s.sessions.revokedAt))));
}

/** A proof counts for `REAUTH_WINDOW_MINUTES`; one dated ahead of clock skew is not believed. */
export function reauthIsFresh(reauthAt: Date | null, now: Date): boolean {
  if (!reauthAt) return false;
  const age = now.getTime() - reauthAt.getTime();
  return age >= -SESSION_CLOCK_SKEW_SECONDS * 1000 && age < REAUTH_WINDOW_MINUTES * 60_000;
}

export async function revokeSession(db: Database, session: Session): Promise<void> {
  await withContext(db, { userId: session.user.id }, (tx) => tx.update(s.sessions).set({ revokedAt: new Date() })
    .where(and(eq(s.sessions.tokenHash, session.tokenHash), isNull(s.sessions.revokedAt))));
}

/** For a lost phone or a shared computer: every session of this person ends, this one included. */
export async function revokeAllSessions(db: Database, userId: string): Promise<void> {
  await withContext(db, { userId }, (tx) => tx.update(s.sessions).set({ revokedAt: new Date() })
    .where(and(eq(s.sessions.userId, userId), isNull(s.sessions.revokedAt))));
}

/**
 * After a sensitive change (bank account, WhatsApp key): every other live session of this person ends, the one in use stays.
 * Runs in the caller's transaction, so the sessions end only if the change itself is saved. Returns how many it ended.
 * Takes the session in use (not two loose strings that are easy to swap). Sessions are marked revoked, never deleted;
 * ones that already expired are left alone and not counted. Row-level security limits it to the sessions of the user in the context.
 */
export async function revokeOtherSessions(tx: Transaction, inUse: Pick<Session, 'user' | 'tokenHash'>, now: Date = new Date()): Promise<number> {
  const ended = await tx.update(s.sessions).set({ revokedAt: now })
    .where(and(eq(s.sessions.userId, inUse.user.id), ne(s.sessions.tokenHash, inUse.tokenHash),
      isNull(s.sessions.revokedAt), gt(s.sessions.expiresAt, now)))
    .returning({ id: s.sessions.id });
  return ended.length;
}

/**
 * The guard looked at the session before the transaction began. A sensitive change asks again inside the transaction, after its
 * locks, so a session that was ended in between (for example by another sensitive change) cannot still make this one.
 */
export async function sessionIsLive(tx: Transaction, inUse: Pick<Session, 'user' | 'tokenHash'>, now: Date = new Date()): Promise<boolean> {
  const [row] = await tx.select({ id: s.sessions.id }).from(s.sessions)
    .where(and(eq(s.sessions.userId, inUse.user.id), eq(s.sessions.tokenHash, inUse.tokenHash),
      isNull(s.sessions.revokedAt), gt(s.sessions.expiresAt, now)));
  return row !== undefined;
}

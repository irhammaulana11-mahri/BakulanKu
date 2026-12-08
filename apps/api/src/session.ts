/** Cookie sessions. The browser holds a random token; the database holds only its SHA-256. */
import { createHash, randomBytes } from 'node:crypto';
import { withContext, type Database } from '@bakulanku/db';
import { schema as s } from '@bakulanku/db';
import { and, eq, gt, isNull } from 'drizzle-orm';

/** `__Host-`: the browser only accepts it from this exact host, so another app on the same domain cannot set it. */
export const SESSION_COOKIE = '__Host-bk_session';
export const SESSION_DAYS = 30;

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
}

export async function createSession(db: Database, userId: string): Promise<{ token: string; user: SessionUser }> {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const user = await withContext(db, { userId }, async (tx) => {
    await tx.insert(s.sessions).values({ userId, tokenHash: hashSessionToken(token), expiresAt });
    const [row] = await tx.select().from(s.users).where(eq(s.users.id, userId));
    return row!;
  });
  return { token, user };
}

/** Null for a missing, unknown, expired or revoked session. */
export async function findSession(db: Database, token: string): Promise<Session | null> {
  const tokenHash = hashSessionToken(token);
  const [session] = await withContext(db, { sessionTokenHash: tokenHash }, (tx) => tx.select().from(s.sessions)
    .where(and(eq(s.sessions.tokenHash, tokenHash), isNull(s.sessions.revokedAt), gt(s.sessions.expiresAt, new Date()))));
  if (!session) return null;
  const [user] = await withContext(db, { userId: session.userId }, (tx) =>
    tx.select().from(s.users).where(eq(s.users.id, session.userId)));
  return user ? { tokenHash, user, totpAt: session.totpAt } : null;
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

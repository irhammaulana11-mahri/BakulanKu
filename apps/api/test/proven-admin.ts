import { eq } from 'drizzle-orm';
import * as s from '../../../packages/db/src/schema';
import type { TestDatabase } from '../../../packages/db/test/setup';
import { hashSessionToken } from '../src/session';

/** Marks a `__Host-bk_session=…` cookie as having passed the admin's second factor (T28), for tests of what comes after it. */
export async function proveAdmin(t: TestDatabase, cookie: string, at = new Date()): Promise<string> {
  await t.owner.db.update(s.sessions).set({ totpAt: at })
    .where(eq(s.sessions.tokenHash, hashSessionToken(cookie.replace('__Host-bk_session=', ''))));
  return cookie;
}

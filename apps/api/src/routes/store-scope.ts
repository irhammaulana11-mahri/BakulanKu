/** Shared plumbing for merchant store routes: run work in the store's context and answer refusals. */
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { recordAudit, type AuditEntry } from '../audit';
import { refusalFor } from '../db-errors';
import type { StoreAccess } from '../guard';
import { todayIn } from '../store-time';
import { Refused, fail } from './errors';

export { Refused };

export const M = '/v1/merchant/stores/:storeId';

export interface StoreDeps {
  db: Database;
  now: () => Date;
}


/** The caller's membership (set by the guard) and their database context. */
export function context(request: FastifyRequest) {
  const store = request.store as StoreAccess;
  return { store, userId: request.session!.user.id, db: { userId: request.session!.user.id, storeId: store.storeId } };
}

async function storeToday(tx: Transaction, storeId: string, now: Date) {
  const [store] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, storeId));
  return todayIn(store!.timezone, now);
}

/** What to write to the audit log when `work` is refused: the action tried, on what, and why (never phone numbers, codes or tokens). */
export type RefusalAudit = Pick<AuditEntry, 'action' | 'category' | 'objectType' | 'objectId' | 'reason'>;

/**
 * Runs `work` in one transaction in the store's context and turns refusals, ours or the database's, into answers.
 * With `onRefusal`, a refused attempt is also recorded in the audit log (rule 4), in its own transaction because the refused one is rolled back.
 */
export async function inStore<T>(deps: StoreDeps, request: FastifyRequest, reply: FastifyReply,
  work: (tx: Transaction, today: string) => Promise<T>, onRefusal?: RefusalAudit) {
  const { db, store, userId } = context(request);
  const refused = async (code: string) => {
    if (!onRefusal) return;
    await recordAudit(deps.db, { ...onRefusal, userId, role: store.role, storeId: store.storeId, result: 'ditolak', detail: { code } })
      .catch(() => request.log.warn({ action: onRefusal.action }, 'refused attempt was not written to the audit log'));
  };
  try {
    return await withContext(deps.db, db, async (tx) => work(tx, await storeToday(tx, db.storeId, deps.now())));
  } catch (error) {
    if (error instanceof Refused) {
      await refused(error.code);
      return fail(reply, error.status, error.code, error.answer);
    }
    const refusal = refusalFor(error);
    if (refusal) {
      await refused(refusal.code);
      return fail(reply, refusal.status, refusal.code, refusal.message);
    }
    throw error;
  }
}

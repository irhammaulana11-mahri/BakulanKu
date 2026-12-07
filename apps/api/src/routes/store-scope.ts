/** Shared plumbing for merchant store routes: run work in the store's context and answer refusals. */
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { refusalFor } from '../db-errors';
import type { StoreAccess } from '../guard';
import { todayIn } from '../store-time';
import { fail } from './errors';

export const M = '/v1/merchant/stores/:storeId';

export interface StoreDeps {
  db: Database;
  now: () => Date;
}

/** Thrown inside a transaction to roll it back and answer with this refusal. */
export class Refused extends Error {
  constructor(readonly status: number, readonly code: string, readonly answer: string) {
    super(code);
  }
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

/** Runs `work` in one transaction in the store's context and turns refusals, ours or the database's, into answers. */
export async function inStore<T>(deps: StoreDeps, request: FastifyRequest, reply: FastifyReply,
  work: (tx: Transaction, today: string) => Promise<T>) {
  const { db } = context(request);
  try {
    return await withContext(deps.db, db, async (tx) => work(tx, await storeToday(tx, db.storeId, deps.now())));
  } catch (error) {
    if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
    const refusal = refusalFor(error);
    if (refusal) return fail(reply, refusal.status, refusal.code, refusal.message);
    throw error;
  }
}

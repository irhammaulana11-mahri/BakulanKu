import { sql } from 'drizzle-orm';
import type { Database, Transaction } from './client';

/** Who is asking. Row-Level Security policies read these as `app.*` settings. */
export interface DbContext {
  /** Authenticated user. */
  userId?: string;
  /** The one store this request operates on; membership is checked by the database. */
  storeId?: string;
  /** Hash of a buyer's secret order link. */
  orderTokenHash?: string;
  /** Hash of the session cookie being looked up. */
  sessionTokenHash?: string;
  /** A merchant registration being created or OTP-verified. */
  registrationId?: string;
}

/**
 * Runs `fn` in a transaction scoped to `context`. All application queries go through here;
 * outside it, policies hide every private row.
 */
export function withContext<T>(db: Database, context: DbContext, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select
      set_config('app.user_id', ${context.userId ?? ''}, true),
      set_config('app.toko_id', ${context.storeId ?? ''}, true),
      set_config('app.token_lacak_hash', ${context.orderTokenHash ?? ''}, true),
      set_config('app.sesi_hash', ${context.sessionTokenHash ?? ''}, true),
      set_config('app.pendaftaran_id', ${context.registrationId ?? ''}, true)`);
    return fn(tx);
  });
}

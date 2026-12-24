import { schema as s, type Transaction } from '@bakulanku/db';
import { withheldFromWorker, type Permission } from '@bakulanku/shared';
import { and, eq } from 'drizzle-orm';

/**
 * What an employee loses because of the worker record linked to their account (TIM-1b). Read inside the stall's own context: the
 * policy of `pekerja` shows an employee only the record linked to them, so this finds that one or nothing.
 */
export async function withheldOf(tx: Transaction, storeId: string, userId: string): Promise<readonly Permission[]> {
  const [worker] = await tx.select({ task: s.workers.task, active: s.workers.active }).from(s.workers)
    .where(and(eq(s.workers.storeId, storeId), eq(s.workers.userId, userId)));
  return withheldFromWorker(worker ?? null);
}

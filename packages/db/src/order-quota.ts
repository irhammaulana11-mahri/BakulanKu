import { ORDER_LIMITS } from '@bakulanku/shared';
import { sql } from 'drizzle-orm';
import type { Transaction } from './client';

/**
 * Whether the store can take one more online order this month (store time zone).
 * Call it in the same transaction that inserts the order: the database then holds a per-store
 * lock until commit, so two buyers cannot both take the last place.
 */
export async function storeCanTakeOrder(tx: Transaction, storeId: string, now: Date): Promise<boolean> {
  const result = await tx.execute<{ ok: boolean }>(sql`select toko_bisa_terima_pesanan(
    ${storeId}, ${now.toISOString()}, ${ORDER_LIMITS.pemula}, ${ORDER_LIMITS.pedagang}, ${ORDER_LIMITS.juragan}) as ok`);
  return result.rows[0]!.ok;
}

import { sql } from 'drizzle-orm';
import type { Plan } from '@bakulanku/shared';
import type { Transaction } from '@bakulanku/db';

export interface PlanOfStore {
  plan: Plan;
  trialEndsAt: Date | null;
  periodEndsAt: Date | null;
  /** The main stall when this is a further stall, else null. */
  parentStoreId: string | null;
}

const asDate = (value: unknown) => (value === null || value === undefined ? null : new Date(value as string | Date));

/**
 * The plan that applies to a stall: its main stall's subscription (migration 0020, `paket_toko`). The function answers only for
 * a member of the stall or an admin, so a caller outside it gets Pemula and nothing else.
 */
export async function planOfStore(tx: Transaction, storeId: string): Promise<PlanOfStore> {
  const rows = (await tx.execute(sql`select * from paket_toko(${storeId}::uuid)`)).rows as {
    paket: Plan; uji_coba_sampai: string | Date | null; periode_berakhir: string | Date | null; induk_id: string | null;
  }[];
  const row = rows[0];
  return {
    plan: row?.paket ?? 'pemula', trialEndsAt: asDate(row?.uji_coba_sampai), periodEndsAt: asDate(row?.periode_berakhir),
    parentStoreId: row?.induk_id ?? null,
  };
}

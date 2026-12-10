import type { ResponseOf } from '@/lib/api';
import { parseAmountInput } from '@/lib/quantity-input';

export type StockTake = ResponseOf<'getStockTake'>;
export type StockTakeLine = StockTake['lines'][number];

export const COUNT_BATCH = 100;

export interface CountDraft { [productId: string]: string }

/** Which lines the person typed something into that differs from what is already saved. */
export function changedCounts(lines: readonly StockTakeLine[], draft: CountDraft, kinds: ReadonlyMap<string, boolean>) {
  const rows: { productId: string; counted: string }[] = [];
  const errors: Record<string, string> = {};
  for (const line of lines) {
    const typed = draft[line.productId];
    if (typed === undefined || typed.trim() === '') continue;
    const parsed = parseAmountInput(typed, { fractions: kinds.get(line.productId) ?? false });
    if (!parsed.ok) { errors[line.productId] = parsed.error; continue; }
    if (parsed.value !== null && parsed.value !== line.counted) rows.push({ productId: line.productId, counted: parsed.value });
  }
  return { rows, errors };
}

export const inBatches = <T,>(rows: readonly T[], size = COUNT_BATCH): T[][] =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));

/** "+2" / "-3" / "Pas": the difference as a person reads it. */
export function describeDifference(difference: string | null): string {
  if (difference === null) return 'Belum dihitung';
  if (/^-?0(\.0+)?$/.test(difference)) return 'Pas';
  const text = difference.replace('.', ',');
  return difference.startsWith('-') ? text : `+${text}`;
}

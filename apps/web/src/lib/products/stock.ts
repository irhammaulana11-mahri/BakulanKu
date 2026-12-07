/** Correcting the stock of one product: goods in, damaged, or a recount. Amounts are in the base unit. */
import { STOCK_MOVEMENT_KINDS, formatStock, parseStock, type apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';
import { parseAmountInput } from '@/lib/quantity-input';

export type AdjustKind = 'masuk' | 'rusak' | 'penyesuaian';
export type MovementKind = (typeof STOCK_MOVEMENT_KINDS)[number];
export type AdjustmentBody = z.input<typeof apiSchema.stockAdjustmentBody>;

export const ADJUST_KINDS: { value: AdjustKind; label: string; amountLabel: string }[] = [
  { value: 'masuk', label: 'Barang masuk', amountLabel: 'Jumlah masuk' },
  { value: 'rusak', label: 'Rusak', amountLabel: 'Jumlah rusak atau hilang' },
  { value: 'penyesuaian', label: 'Hitung ulang', amountLabel: 'Jumlah di rak sekarang' },
];

/** One tap fills the reason; it can still be edited. */
export const REASON_CHIPS: Record<AdjustKind, string[]> = {
  masuk: ['Kulakan', 'Kiriman sales', 'Retur pembeli'],
  rusak: ['Kedaluwarsa', 'Rusak atau pecah', 'Hilang'],
  penyesuaian: ['Hitung rak', 'Salah catat'],
};

export interface AdjustmentDraft {
  kind: AdjustKind;
  /** As typed, e.g. "10" or "2,5". */
  amount: string;
  reason: string;
}

export const STOCK_MESSAGES = {
  amount: 'Isi jumlahnya',
  positive: 'Jumlah harus lebih dari 0',
  reason: 'Tulis alasannya (minimal 3 huruf)',
} as const;

export function validateAdjustment(draft: AdjustmentDraft, { fractions }: { fractions: boolean }): Record<string, string> {
  const errors: Record<string, string> = {};
  const parsed = parseAmountInput(draft.amount, { fractions });
  if (!parsed.ok) errors.amount = parsed.error;
  else if (parsed.value === null) errors.amount = STOCK_MESSAGES.amount;
  else if (draft.kind !== 'penyesuaian' && parseStock(parsed.value) === 0n) errors.amount = STOCK_MESSAGES.positive;
  if (draft.reason.trim().length < 3) errors.reason = STOCK_MESSAGES.reason;
  return errors;
}

/** Call after validation. */
export function toAdjustmentBody(productId: string, draft: AdjustmentDraft, { fractions }: { fractions: boolean }): AdjustmentBody {
  const parsed = parseAmountInput(draft.amount, { fractions });
  const amount = parsed.ok && parsed.value !== null ? parsed.value : '0';
  const reason = draft.reason.trim();
  return draft.kind === 'penyesuaian'
    ? { productId, kind: 'penyesuaian', countedQuantity: amount, reason }
    : { productId, kind: draft.kind, quantity: amount, reason };
}

/** Stock after the change, for "Stok jadi …". Null while the amount is not a number yet. */
export function previewStock(current: string, kind: AdjustKind, amount: string | null): string | null {
  if (amount === null) return null;
  const now = parseStock(current);
  const value = parseStock(amount);
  if (kind === 'masuk') return formatStock(now + value);
  if (kind === 'rusak') return formatStock(now - value);
  return formatStock(value);
}

const MOVEMENT_LABELS: Record<MovementKind, string> = {
  masuk: 'Barang masuk', keluar: 'Terjual', penyesuaian: 'Hitung ulang', rusak: 'Rusak',
};

export function formatMovement(movement: { kind: MovementKind; quantity: string }, unit: string) {
  const negative = movement.quantity.startsWith('-');
  const digits = movement.quantity.replace('-', '').replace('.', ',');
  return { label: MOVEMENT_LABELS[movement.kind], amount: `${negative ? '−' : '+'}${digits} ${unit}` };
}

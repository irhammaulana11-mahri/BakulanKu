import { stockQuantitySchema, type StockQuantity } from '@bakulanku/shared';

export type AmountResult = { ok: true; value: StockQuantity | null } | { ok: false; error: string };

export const AMOUNT_ERRORS = {
  invalid: 'Isi dengan angka, misal 2 atau 1,5',
  whole: 'Jumlah harus angka bulat',
} as const;

/**
 * Reads a typed amount ("12", "1,5", "0.25") into a decimal string. Empty is `null`.
 * Fractions are allowed only for weighed goods.
 */
export function parseAmountInput(text: string, { fractions }: { fractions: boolean }): AmountResult {
  const trimmed = text.trim().replace(',', '.');
  if (!trimmed) return { ok: true, value: null };
  if (!stockQuantitySchema.safeParse(trimmed).success) return { ok: false, error: AMOUNT_ERRORS.invalid };
  const [whole = '0', fraction = ''] = trimmed.split('.');
  const cleanFraction = fraction.replace(/0+$/, '');
  if (cleanFraction && !fractions) return { ok: false, error: AMOUNT_ERRORS.whole };
  const cleanWhole = whole.replace(/^0+(?=\d)/, '');
  return { ok: true, value: cleanFraction ? `${cleanWhole}.${cleanFraction}` : cleanWhole };
}

/** Writes a decimal string the Indonesian way: "1.5" -> "1,5". */
export function formatAmountInput(value: string | null): string {
  return value === null ? '' : value.replace('.', ',');
}

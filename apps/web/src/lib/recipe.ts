import { formatRupiah } from '@bakulanku/shared';

export type AmountResult = { ok: true; value: string } | { ok: false; error: string };

/** What typing a unit means in the ingredient's own base unit: a fraction num/den of one of the base unit. */
const CONVERSIONS: Record<string, Record<string, [number, number]>> = {
  kg: { kg: [1, 1], g: [1, 1000], gram: [1, 1000], ons: [1, 10] },
  gram: { gram: [1, 1], g: [1, 1], kg: [1000, 1] },
  ons: { ons: [1, 1], g: [1, 100], gram: [1, 100] },
  liter: { liter: [1, 1], l: [1, 1], ml: [1, 1000] },
  l: { liter: [1, 1], l: [1, 1], ml: [1, 1000] },
};

const TYPED = /^(\d+)(?:[.,](\d{1,3}))?\s*([a-z]*)$/i;

/**
 * An amount of a recipe as typed ("200 g", "0,2", "150 ml") in the base unit of the ingredient, written as stock is: up to three
 * decimals. Grams and millilitres are accepted for kilograms and litres, so nobody has to count in thousandths.
 */
export function parseRecipeAmount(text: string, baseUnit: string): AmountResult {
  const match = TYPED.exec(text.trim().toLowerCase());
  if (!match) return { ok: false, error: 'Isi takaran dengan angka, misalnya 200 g atau 0,2.' };
  const [, whole = '0', fraction = '', suffix = ''] = match;
  const unit = baseUnit.trim().toLowerCase();
  const [num, den] = suffix === '' || suffix === unit ? [1, 1] : CONVERSIONS[unit]?.[suffix] ?? [0, 0];
  if (den === 0) return { ok: false, error: `Satuan ${suffix} tidak cocok untuk bahan yang dihitung per ${baseUnit}.` };
  const typed = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
  const scaled = typed * BigInt(num);
  if (scaled % BigInt(den) !== 0n) return { ok: false, error: 'Takaran terlalu kecil: paling kecil seperseribu satuan bahan.' };
  const thousandths = scaled / BigInt(den);
  if (thousandths === 0n) return { ok: false, error: 'Takaran harus lebih dari nol.' };
  const decimals = (thousandths % 1000n).toString().padStart(3, '0').replace(/0+$/, '');
  return { ok: true, value: `${thousandths / 1000n}${decimals && `.${decimals}`}` };
}

/** The owner's view of one portion: price against the cost of its ingredients. Null when there is no price to compare. */
export function formatMargin(price: number | null, cost: number | null): string | null {
  if (price === null) return null;
  if (cost === null) return 'Perkiraan belum lengkap: ada bahan yang belum pernah dikulak';
  return price >= cost ? `Untung kotor ${formatRupiah(price - cost)} per porsi` : `Rugi ${formatRupiah(cost - price)} per porsi`;
}

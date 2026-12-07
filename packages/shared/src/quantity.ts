import { z } from 'zod';
import { assertRupiah, type Rupiah } from './money';

export const UNITS = ['kg', 'ikat', 'butir', 'buah', 'pak'] as const;
export type Unit = (typeof UNITS)[number];

/** Weighed goods round to the nearest Rp100, matching the price confirmation mockup. */
export const WEIGHED_ROUNDING_RUPIAH = 100n;

/** Matches DECIMAL(10,3). Quantities travel as strings so no float ever touches them. */
export const quantitySchema = z
  .string()
  .regex(/^\d{1,7}(\.\d{1,3})?$/, 'Jumlah tidak valid (paling banyak 3 angka di belakang koma)');
export type Quantity = z.infer<typeof quantitySchema>;

/** Returns the quantity as integer thousandths (grams for kg). */
export function parseQuantity(quantity: Quantity): bigint {
  const [whole = '0', fraction = ''] = quantitySchema.parse(quantity).split('.');
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
}

export function isValidQuantityForUnit(quantity: Quantity, unit: Unit): boolean {
  return unit === 'kg' || parseQuantity(quantity) % 1000n === 0n;
}

export function lineTotal(unitPrice: Rupiah, quantity: Quantity, unit: Unit): Rupiah {
  assertRupiah(unitPrice);
  if (unitPrice < 0) throw new RangeError('Price cannot be negative');
  if (!isValidQuantityForUnit(quantity, unit)) throw new RangeError(`${unit} cannot be sold in fractions`);

  const thousandths = BigInt(unitPrice) * parseQuantity(quantity); // rupiah * 1000
  const step = unit === 'kg' ? WEIGHED_ROUNDING_RUPIAH : 1n;
  const divisor = 1000n * step;
  const total = Number(((thousandths + divisor / 2n) / divisor) * step);
  assertRupiah(total);
  return total;
}

export function formatQuantity(quantity: Quantity, unit: Unit): string {
  const trimmed = quantity.includes('.') ? quantity.replace(/\.?0+$/, '') : quantity;
  return `${trimmed.replace('.', ',')} ${unit}`;
}

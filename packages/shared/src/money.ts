import { z } from 'zod';

/** Rupiah is a whole number (BIGINT in the database), never a float. */
export const rupiahSchema = z.int().min(0);
export type Rupiah = number;

export function assertRupiah(amount: number): void {
  if (!Number.isSafeInteger(amount)) throw new RangeError(`Not a whole rupiah amount: ${amount}`);
}

export function sumRupiah(amounts: readonly Rupiah[]): Rupiah {
  return amounts.reduce((total, amount) => {
    assertRupiah(amount);
    const next = total + amount;
    assertRupiah(next);
    return next;
  }, 0);
}

export function formatRupiah(amount: number): string {
  assertRupiah(amount);
  const digits = Math.abs(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${amount < 0 ? '-' : ''}Rp${digits}`;
}

/** Cost of goods leaving stock, by weighted average, without ever storing a fractional average. */
import type { Rupiah } from './money';
import { parseStock } from './units';

/**
 * The share of `stockValue` (total cost of what is on hand) carried by `quantity` leaving,
 * rounded half up to whole rupiah. Never more than the whole value; zero when nothing is on hand.
 * (Phase 3 falls back to the last purchase cost when the balance is zero or minus.)
 */
export function costOfStock(stockValue: Rupiah, onHand: string, quantity: string): Rupiah {
  const held = parseStock(onHand);
  if (held <= 0n || stockValue <= 0) return 0;
  const leaving = parseStock(quantity);
  const taken = leaving < held ? leaving : held;
  return Number((BigInt(stockValue) * taken * 2n + held) / (2n * held));
}

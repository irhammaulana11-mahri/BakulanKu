import { costOfStock } from './stock-cost';
import { formatStock, parseStock } from './units';

/**
 * Stock of one ingredient used by a sold menu line: portions (in the menu's base unit) times the amount one portion needs, both in
 * thousandths, rounded half up to three decimals. Null when it rounds to nothing, because a stock movement may not be zero.
 */
export function recipeQuantity(menuBaseQuantity: string, perUnit: string): string | null {
  const product = parseStock(menuBaseQuantity) * parseStock(perUnit);
  const thousandths = (product + 500n) / 1000n;
  return thousandths === 0n ? null : formatStock(thousandths);
}

/** What a menu line cost: its ingredients' weighted-average cost added up. Null (unknown) when any ingredient has no stock or no value. */
export function recipeCost(parts: ReadonlyArray<{ quantity: string; onHand: string; value: number }>): number | null {
  let total = 0;
  for (const part of parts) {
    if (part.value <= 0 || parseStock(part.onHand) <= 0n) return null;
    total += costOfStock(part.value, part.onHand, part.quantity);
  }
  return total;
}

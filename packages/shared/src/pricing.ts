import type { Rupiah } from './money';
import { lineTotal, parseQuantity, type LineKind, type Quantity } from './quantity';

export interface UnitPrice {
  /** Normal price of one selling unit; for daily-priced goods, today's price. */
  price: Rupiah;
  /** Omit when there is none, or when canUse() says the store's plan has no wholesale prices. */
  wholesale?: { price: Rupiah; minQuantity: Quantity };
}

/**
 * Wholesale applies to one line, counted in that line's own unit, and only when it is
 * actually cheaper: a daily price can drop below a fixed wholesale price.
 */
export function resolveUnitPrice(quantity: Quantity, { price, wholesale }: UnitPrice): Rupiah {
  if (!wholesale || parseQuantity(quantity) < parseQuantity(wholesale.minQuantity)) return price;
  return Math.min(price, wholesale.price);
}

/** Use the final (weighed) quantity when there is one: it decides the wholesale tier. */
export function priceLine(quantity: Quantity, unitPrice: UnitPrice, kind: LineKind): { unitPrice: Rupiah; total: Rupiah } {
  const applied = resolveUnitPrice(quantity, unitPrice);
  return { unitPrice: applied, total: lineTotal(applied, quantity, kind) };
}

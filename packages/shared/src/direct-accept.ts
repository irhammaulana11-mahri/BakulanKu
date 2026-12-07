/**
 * "Konfirmasi pintar": an order of packaged goods that stock covers needs no price confirmation.
 * The caller must read stock with the product rows locked, in the transaction that accepts.
 */
import type { ProductKind } from './product';
import type { Quantity } from './quantity';
import { parseStock, toBaseQuantity, type StockQuantity } from './units';

export interface AcceptLine {
  productId: string;
  kind: ProductKind;
  quantity: Quantity;
  /** Base units in one selling unit, as copied onto the order item. */
  unitContent: StockQuantity;
}

export interface StockLevel {
  /** May be negative. */
  onHand: string;
  /** Promised to other accepted orders that are not finished yet. */
  reserved: StockQuantity;
  /** The merchant's manual "habis" switch. */
  inStock: boolean;
}

export const ACCEPT_BLOCKERS = ['perlu_konfirmasi', 'stok_kurang'] as const;

export interface AcceptBlocker {
  productId: string;
  reason: (typeof ACCEPT_BLOCKERS)[number];
}

/** One entry per product that stands in the way. A missing stock record counts as short. */
export function directAcceptBlockers(
  lines: readonly AcceptLine[],
  stock: Readonly<Record<string, StockLevel>>,
): AcceptBlocker[] {
  const needed = new Map<string, bigint>();
  const blockers = new Map<string, AcceptBlocker['reason']>();

  for (const { productId, kind, quantity, unitContent } of lines) {
    if (kind !== 'kemasan') blockers.set(productId, 'perlu_konfirmasi');
    else needed.set(productId, (needed.get(productId) ?? 0n) + parseStock(toBaseQuantity(quantity, unitContent)));
  }

  for (const [productId, amount] of needed) {
    const level = stock[productId];
    if (!level?.inStock || parseStock(level.onHand) - parseStock(level.reserved) < amount) {
      blockers.set(productId, 'stok_kurang');
    }
  }

  return [...blockers].map(([productId, reason]) => ({ productId, reason }));
}

export function canAcceptDirectly(lines: readonly AcceptLine[], stock: Readonly<Record<string, StockLevel>>): boolean {
  return lines.length > 0 && directAcceptBlockers(lines, stock).length === 0;
}

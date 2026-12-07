/** How a product is sold (PRD section 3a). */
export const PRODUCT_KINDS = ['timbang', 'satuan', 'kemasan'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

/** Decides rounding and whether fractions are allowed, see `lineTotal`. */
export function isWeighedLine(kind: ProductKind, isBaseUnit: boolean): boolean {
  return kind === 'timbang' && isBaseUnit;
}

export function requiresStockTracking(kind: ProductKind): boolean {
  return kind === 'kemasan';
}

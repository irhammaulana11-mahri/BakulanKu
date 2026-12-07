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

/**
 * Categories every new store starts with (PRD section 3a). The merchant may rename them, but a
 * tobacco category stays one. The database function `buat_kategori_bawaan` creates the same list.
 */
export const DEFAULT_CATEGORIES = [
  { name: 'Sayur & buah', tobacco: false },
  { name: 'Daging, ayam & ikan', tobacco: false },
  { name: 'Bumbu & rempah', tobacco: false },
  { name: 'Telur', tobacco: false },
  { name: 'Beras & tepung', tobacco: false },
  { name: 'Minyak & gula', tobacco: false },
  { name: 'Mi & makanan instan', tobacco: false },
  { name: 'Kopi, teh & minuman', tobacco: false },
  { name: 'Sabun & perawatan diri', tobacco: false },
  { name: 'Kebutuhan rumah tangga', tobacco: false },
  { name: 'Rokok', tobacco: true },
  { name: 'Lainnya', tobacco: false },
] as const;

/**
 * The only units tobacco may be sold in (never per stick, rule 15). The database function
 * `satuan_tembakau_sah` holds the same list.
 */
export const TOBACCO_UNITS = ['bungkus', 'slop', 'dus'] as const;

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
 * Categories every new store starts with (PRD section 3a, list of the PO 12 Des 2026). The merchant may rename them, but a
 * tobacco category stays one. The database function `buat_kategori_bawaan` creates the same list.
 */
export const DEFAULT_CATEGORIES = [
  { name: 'Sayur & buah', tobacco: false },
  { name: 'Daging, ayam & ikan', tobacco: false },
  { name: 'Sembako & curah', tobacco: false },
  { name: 'Mie instan & makanan kering', tobacco: false },
  { name: 'Bumbu dapur & bahan masakan', tobacco: false },
  { name: 'Minuman & sachet', tobacco: false },
  { name: 'Minuman dingin', tobacco: false },
  { name: 'Jajanan & snack', tobacco: false },
  { name: 'Rokok & tembakau', tobacco: true },
  { name: 'Kebersihan diri', tobacco: false },
  { name: 'Kebersihan rumah', tobacco: false },
  { name: 'Perlengkapan bayi', tobacco: false },
  { name: 'Plastik & perlengkapan warung', tobacco: false },
  { name: 'Obat-obatan & gas', tobacco: false },
  { name: 'Lainnya', tobacco: false },
] as const;

/**
 * The only units tobacco may be sold in (never per stick, rule 15). The database function
 * `satuan_tembakau_sah` holds the same list.
 */
export const TOBACCO_UNITS = ['bungkus', 'slop', 'dus'] as const;

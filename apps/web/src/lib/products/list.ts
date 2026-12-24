import { formatRupiah, parseStock, type ProductKind } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';

export type Product = ResponseOf<'listProducts'>['items'][number];
export type Category = ResponseOf<'listCategories'>['items'][number];

export const KIND_LABELS: Record<ProductKind, string> = { timbang: 'Timbang', satuan: 'Satuan', kemasan: 'Kemasan' };

/** Category filter: a category id, every product, or products without a category. */
export type CategoryFilter = string | 'semua' | 'tanpa';

/** What the list shows: everything, what is sold, or the raw materials of recipes. */
export type TypeFilter = 'semua' | 'dijual' | 'bahan';

/** Kinds of stall that mostly cook or bake, where a menu is made of ingredients: the recipe is offered to them up front. */
export const RECIPE_GOODS: readonly string[] = ['makanan_minuman', 'jajanan_kue'];

export function filterProducts(
  products: readonly Product[],
  { q, categoryId, type = 'semua' }: { q: string; categoryId: CategoryFilter; type?: TypeFilter },
) {
  const needle = q.trim().toLocaleLowerCase('id');
  return products.filter((p) => {
    if (type === 'dijual' && p.isIngredient) return false;
    if (type === 'bahan' && !p.isIngredient) return false;
    if (categoryId === 'tanpa' && p.categoryId !== null) return false;
    if (categoryId !== 'semua' && categoryId !== 'tanpa' && p.categoryId !== categoryId) return false;
    return !needle || p.name.toLocaleLowerCase('id').includes(needle);
  });
}

export interface ProductGroup {
  key: string;
  title: string;
  items: Product[];
}

/** Sections in the store's category order; products without a category come last. */
export function groupByCategory(products: readonly Product[], categories: readonly Category[]): ProductGroup[] {
  const groups: ProductGroup[] = categories.map((c) => ({
    key: c.id, title: c.name, items: products.filter((p) => p.categoryId === c.id),
  }));
  const known = new Set(categories.map((c) => c.id));
  groups.push({ key: 'tanpa', title: 'Tanpa kategori', items: products.filter((p) => !p.categoryId || !known.has(p.categoryId)) });
  return groups.filter((g) => g.items.length > 0);
}

export type StockLevel = 'habis' | 'menipis' | 'aman';

/**
 * Empty stock is shown on every plan; "running low" is the plan's low-stock warning.
 * Null when stock is not tracked or the user may not see it.
 */
export function stockLevel(product: Product, { lowStockAlert }: { lowStockAlert: boolean }): StockLevel | null {
  if (!product.tracksStock || product.stock === null) return null;
  const stock = parseStock(product.stock);
  if (stock <= 0n) return 'habis';
  const minimum = product.minStock === null ? 0n : parseStock(product.minStock);
  return lowStockAlert && minimum > 0n && stock <= minimum ? 'menipis' : 'aman';
}

export function formatStockAmount(stock: string, unit: string): string {
  return `${stock.replace('.', ',')} ${unit}`;
}

export function priceLabel(product: Pick<Product, 'price' | 'unit'> & { isIngredient?: boolean }): string {
  if (product.isIngredient) return 'Tidak dijual';
  return product.price === null ? 'Belum ada harga' : `${formatRupiah(product.price)} / ${product.unit}`;
}

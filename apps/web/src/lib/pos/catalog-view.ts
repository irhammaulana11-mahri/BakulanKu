import { filterProducts, type Category, type CategoryFilter, type Product } from '@/lib/products/list';

export type CatalogPageSize = 12 | 24 | 48 | 'semua';

/** What the Kasir catalog shows: category choices, the filtered goods, and the page asked for (clamped to the last page). */
export function viewSaleCatalog(
  products: Product[],
  categories: Category[],
  { q, categoryId, pageSize, page }: { q: string; categoryId: CategoryFilter; pageSize: CatalogPageSize; page: number },
) {
  const used = categories.filter((c) => products.some((p) => p.categoryId === c.id));
  const filters: { value: CategoryFilter; label: string }[] = [
    { value: 'semua', label: 'Semua' },
    ...used.map((c) => ({ value: c.id, label: c.name })),
  ];
  const shown = filterProducts(products, { q, categoryId }).filter((p) => p.isActive);
  const totalItems = shown.length;
  const perPage = pageSize === 'semua' ? Math.max(totalItems, 1) : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * perPage;
  const visibleProducts = shown.slice(startIndex, startIndex + perPage);
  return { filters, shown, totalItems, perPage, totalPages, currentPage, startIndex, visibleProducts };
}

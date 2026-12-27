import { describe, expect, it } from 'vitest';
import { viewSaleCatalog } from '@/lib/pos/catalog-view';
import type { Category, Product } from '@/lib/products/list';

const product = (id: string, extra: Partial<Product> = {}) => ({ id, name: `Barang ${id}`, categoryId: null, isActive: true, ...extra }) as Product;
const category = (id: string, name: string) => ({ id, name }) as Category;

const products = Array.from({ length: 30 }, (_, i) => product(`p${i + 1}`, i === 0 ? { categoryId: 'c1' } : {}));

describe('the Kasir catalog view', () => {
  it('shows one page at a time and clamps the page to the last one', () => {
    const first = viewSaleCatalog(products, [], { q: '', categoryId: 'semua', pageSize: 12, page: 1 });
    expect(first.totalItems).toBe(30);
    expect(first.totalPages).toBe(3);
    expect(first.visibleProducts.map((p) => p.id)).toEqual(products.slice(0, 12).map((p) => p.id));
    const beyond = viewSaleCatalog(products, [], { q: '', categoryId: 'semua', pageSize: 12, page: 99 });
    expect(beyond.currentPage).toBe(3);
    expect(beyond.startIndex).toBe(24);
    expect(beyond.visibleProducts).toHaveLength(6);
  });

  it('shows everything on one page for "semua" and hides inactive goods', () => {
    const withInactive = [...products, product('off', { isActive: false })];
    const all = viewSaleCatalog(withInactive, [], { q: '', categoryId: 'semua', pageSize: 'semua', page: 1 });
    expect(all.totalItems).toBe(30);
    expect(all.totalPages).toBe(1);
    expect(all.visibleProducts).toHaveLength(30);
  });

  it('offers only categories that have goods, after "Semua"', () => {
    const view = viewSaleCatalog(products, [category('c1', 'Minuman'), category('c2', 'Kosong')], { q: '', categoryId: 'semua', pageSize: 12, page: 1 });
    expect(view.filters).toEqual([{ value: 'semua', label: 'Semua' }, { value: 'c1', label: 'Minuman' }]);
  });

  it('keeps one empty page when nothing matches', () => {
    const none = viewSaleCatalog(products, [], { q: 'tidak ada', categoryId: 'semua', pageSize: 'semua', page: 1 });
    expect(none.totalItems).toBe(0);
    expect(none.totalPages).toBe(1);
    expect(none.visibleProducts).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { filterProducts, formatStockAmount, groupByCategory, priceLabel, stockLevel } from '@/lib/products/list';
import { product } from './support/products';

const SAYUR = { id: '11111111-1111-4111-8111-111111111111', name: 'Sayur & buah', sortOrder: 1, isTobacco: false };
const SABUN = { id: '22222222-2222-4222-8222-222222222222', name: 'Sabun & perawatan diri', sortOrder: 2, isTobacco: false };

describe('filterProducts', () => {
  const chili = product({ name: 'Cabai Rawit', categoryId: SAYUR.id });
  const soap = product({ name: 'Sabun Lifebuoy', categoryId: SABUN.id, kind: 'kemasan' });
  const loose = product({ name: 'Kelapa', categoryId: null });
  const all = [chili, soap, loose];

  it('searches names ignoring case and extra spaces', () => {
    expect(filterProducts(all, { q: '  rawit ', categoryId: 'semua' })).toEqual([chili]);
    expect(filterProducts(all, { q: 'SABUN', categoryId: 'semua' })).toEqual([soap]);
    expect(filterProducts(all, { q: '', categoryId: 'semua' })).toEqual(all);
  });

  it('filters by category, and by "no category"', () => {
    expect(filterProducts(all, { q: '', categoryId: SABUN.id })).toEqual([soap]);
    expect(filterProducts(all, { q: '', categoryId: 'tanpa' })).toEqual([loose]);
    expect(filterProducts(all, { q: 'cabai', categoryId: SABUN.id })).toEqual([]);
  });
});

describe('groupByCategory', () => {
  it('follows the category order and puts products without a category last', () => {
    const chili = product({ categoryId: SAYUR.id });
    const soap = product({ categoryId: SABUN.id });
    const loose = product({ categoryId: null });
    const groups = groupByCategory([loose, soap, chili], [SABUN, SAYUR].sort((a, b) => a.sortOrder - b.sortOrder));
    expect(groups.map((g) => [g.title, g.items])).toEqual([
      ['Sayur & buah', [chili]], ['Sabun & perawatan diri', [soap]], ['Tanpa kategori', [loose]],
    ]);
  });

  it('skips empty categories', () => {
    expect(groupByCategory([product({ categoryId: SAYUR.id })], [SAYUR, SABUN]).map((g) => g.title)).toEqual(['Sayur & buah']);
  });
});

describe('stockLevel', () => {
  const tracked = (stock: string | null, minStock: string | null) =>
    product({ kind: 'kemasan', unit: 'pcs', photoId: null, tracksStock: true, stock, minStock });

  it('says nothing when stock is not tracked or not visible', () => {
    expect(stockLevel(product(), { lowStockAlert: true })).toBeNull();
    expect(stockLevel(tracked(null, '5'), { lowStockAlert: true })).toBeNull();
  });

  it('marks empty stock on every plan', () => {
    expect(stockLevel(tracked('0', null), { lowStockAlert: false })).toBe('habis');
    expect(stockLevel(tracked('-2', '5'), { lowStockAlert: true })).toBe('habis');
  });

  it('marks stock at or under the minimum only when the plan has low-stock warnings', () => {
    expect(stockLevel(tracked('5', '5'), { lowStockAlert: true })).toBe('menipis');
    expect(stockLevel(tracked('4.5', '5'), { lowStockAlert: true })).toBe('menipis');
    expect(stockLevel(tracked('6', '5'), { lowStockAlert: true })).toBe('aman');
    expect(stockLevel(tracked('5', '5'), { lowStockAlert: false })).toBe('aman');
    expect(stockLevel(tracked('3', '0'), { lowStockAlert: true })).toBe('aman');
  });
});

describe('labels', () => {
  it('writes stock with a decimal comma and its unit', () => {
    expect(formatStockAmount('24', 'pcs')).toBe('24 pcs');
    expect(formatStockAmount('1.5', 'kg')).toBe('1,5 kg');
    expect(formatStockAmount('-3', 'pcs')).toBe('-3 pcs');
  });

  it('writes the price per base unit', () => {
    expect(priceLabel(product({ price: 38000, unit: 'kg' }))).toBe('Rp38.000 / kg');
    expect(priceLabel(product({ price: null }))).toBe('Belum ada harga');
  });
});

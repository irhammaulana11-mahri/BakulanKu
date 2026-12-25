import type { ResponseOf } from '@/lib/api';

export type Product = ResponseOf<'listProducts'>['items'][number];

let counter = 0;
export const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

export function product(overrides: Partial<Product> = {}): Product {
  const id = overrides.id ?? uuid();
  return {
    id, name: 'Cabai rawit', categoryId: null, kind: 'timbang', unit: 'kg', barcode: null,
    isActive: true, inStock: true, isTobacco: false, photoId: null, tracksStock: false, isIngredient: false, serviceDurationHours: null, recipeCount: 0, stock: null, minStock: null, price: 60000,
    units: [{ id: uuid(), name: overrides.unit ?? 'kg', content: '1', isBase: true, wholesale: null, price: null, isActive: true }],
    ...overrides,
  };
}

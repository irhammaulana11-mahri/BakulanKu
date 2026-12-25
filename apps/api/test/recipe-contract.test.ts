/** The contract of ingredients and recipes: the routes, who may call them, and what the bodies accept. */
import { apiSchema as s } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';

const M = '/v1/merchant/stores/:storeId';
const route = (method: string, url: string) => contract.find((r) => r.method === method && r.url === `${M}${url}`);
const ID_A = '00000000-0000-4000-8000-000000000801';
const ID_B = '00000000-0000-4000-8000-000000000802';

describe('the recipe routes', () => {
  it.each([['GET', 'produk.lihat'], ['PUT', 'produk.ubah']] as const)('%s /products/:productId/recipe needs %s', (method, permission) => {
    const found = route(method, '/products/:productId/recipe');
    expect(found, 'is declared').toBeDefined();
    expect(found!.auth).toBe('session');
    expect(found!.permission).toBe(permission);
  });
});

describe('recipeBody', () => {
  it('takes up to 30 ingredients with an amount above zero', () => {
    expect(s.recipeBody.safeParse({ items: [{ ingredientId: ID_A, quantity: '0.200' }, { ingredientId: ID_B, quantity: '2' }] }).success).toBe(true);
    expect(s.recipeBody.safeParse({ items: [] }).success).toBe(true);
  });
  it('refuses an amount of zero or below, the same ingredient twice, and more than 30', () => {
    expect(s.recipeBody.safeParse({ items: [{ ingredientId: ID_A, quantity: '0' }] }).success).toBe(false);
    expect(s.recipeBody.safeParse({ items: [{ ingredientId: ID_A, quantity: '-1' }] }).success).toBe(false);
    expect(s.recipeBody.safeParse({ items: [{ ingredientId: ID_A, quantity: '1' }, { ingredientId: ID_A, quantity: '2' }] }).success).toBe(false);
    const many = Array.from({ length: 31 }, (_, index) => ({ ingredientId: `00000000-0000-4000-8000-${String(900 + index).padStart(12, '0')}`, quantity: '1' }));
    expect(s.recipeBody.safeParse({ items: many }).success).toBe(false);
  });
});

describe('products and their list', () => {
  it('accepts the ingredient flag on create and change, and a type on the list query', () => {
    const base = { name: 'Beras', kind: 'satuan', unit: 'kg', price: 1000 };
    expect(s.productBody.safeParse({ ...base, isIngredient: true }).success).toBe(true);
    expect(s.productPatchBody.safeParse({ isIngredient: false }).success).toBe(true);
    expect(s.productQuery.parse({}).type).toBe('all');
    expect(s.productQuery.safeParse({ type: 'ingredient' }).success).toBe(true);
    expect(s.productQuery.safeParse({ type: 'nope' }).success).toBe(false);
  });
  it('shows the flag and the number of ingredients on a product', () => {
    const shown = { id: ID_A, name: 'Nasi', categoryId: null, kind: 'satuan', unit: 'porsi', barcode: null, isActive: true, inStock: true, isTobacco: false,
      tracksStock: false, photoId: null, serviceDurationHours: null, stock: null, minStock: null, price: 15000, units: [], isIngredient: false, recipeCount: 2 };
    expect(s.product.parse(shown)).toMatchObject({ isIngredient: false, recipeCount: 2 });
  });
});

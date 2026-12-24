import { api } from '@/lib/api';
import type { Category, Product } from './list';

const PAGE = 100;
/** Safety stop: 2.000 products. */
const MAX_PAGES = 20;

/** Every product of the store, page by page, so search and filters work instantly on the phone. */
export async function fetchAllProducts(storeId: string, signal?: AbortSignal, type: 'sale' | 'ingredient' | 'all' = 'all'): Promise<Product[]> {
  const items: Product[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await api.request('listProducts', { params: { storeId }, query: { limit: PAGE, cursor, ...(type !== 'all' && { type }) }, signal });
    items.push(...result.items);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return items;
}

export async function fetchCatalog(storeId: string, signal?: AbortSignal, type: 'sale' | 'ingredient' | 'all' = 'all'): Promise<{ products: Product[]; categories: Category[] }> {
  const [products, categories] = await Promise.all([
    fetchAllProducts(storeId, signal, type),
    api.request('listCategories', { params: { storeId }, signal }),
  ]);
  return { products, categories: categories.items };
}

/**
 * The contract has no "get one product" route, so a single product is found in the full list.
 * Null when it is not (or no longer) in this store.
 */
export async function fetchProduct(storeId: string, productId: string, signal?: AbortSignal) {
  const { products, categories } = await fetchCatalog(storeId, signal);
  return { product: products.find((p) => p.id === productId) ?? null, categories };
}

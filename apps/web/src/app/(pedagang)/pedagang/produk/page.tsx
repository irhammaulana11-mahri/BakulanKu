import type { Metadata } from 'next';
import { ProductListScreen } from '@/components/merchant/products/product-list-screen';

export const metadata: Metadata = { title: 'Produk' };

export default function Page() {
  return <ProductListScreen />;
}

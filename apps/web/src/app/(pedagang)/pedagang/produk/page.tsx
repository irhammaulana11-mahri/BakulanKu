import type { Metadata } from 'next';
import { ProductListScreen } from '@/components/merchant/products/product-list-screen';

export const metadata: Metadata = { title: 'Produk' };

export default async function Page({ searchParams }: { searchParams: Promise<{ stok?: string }> }) {
  const { stok } = await searchParams;
  return <ProductListScreen initialStockFilter={stok === 'perhatian' ? 'perhatian' : 'semua'} />;
}

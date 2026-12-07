import type { Metadata } from 'next';
import { ProductDetailScreen } from '@/components/merchant/products/product-detail-screen';

export const metadata: Metadata = { title: 'Barang' };

export default async function Page({ params }: PageProps<'/pedagang/produk/[productId]'>) {
  const { productId } = await params;
  return <ProductDetailScreen productId={productId} />;
}

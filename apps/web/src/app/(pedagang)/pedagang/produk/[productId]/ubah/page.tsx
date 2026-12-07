import type { Metadata } from 'next';
import { ProductEditor } from '@/components/merchant/products/product-editor';

export const metadata: Metadata = { title: 'Ubah barang' };

export default async function Page({ params }: PageProps<'/pedagang/produk/[productId]/ubah'>) {
  const { productId } = await params;
  return <ProductEditor productId={productId} />;
}

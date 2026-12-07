import type { Metadata } from 'next';
import { ProductEditor } from '@/components/merchant/products/product-editor';

export const metadata: Metadata = { title: 'Tambah barang' };

export default function Page() {
  return <ProductEditor />;
}

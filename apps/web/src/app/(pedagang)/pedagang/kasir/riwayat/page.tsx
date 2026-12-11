import type { Metadata } from 'next';
import { PosHistory } from '@/components/merchant/pos/pos-history';

export const metadata: Metadata = { title: 'Penjualan kasir' };

export default function Page() {
  return <PosHistory />;
}

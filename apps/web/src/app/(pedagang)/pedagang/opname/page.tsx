import type { Metadata } from 'next';
import { StockTakeScreen } from '@/components/merchant/stock-take/stock-take-screen';

export const metadata: Metadata = { title: 'Stok opname' };

export default function Page() {
  return <StockTakeScreen />;
}

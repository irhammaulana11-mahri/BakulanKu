import type { Metadata } from 'next';
import { BestSellersScreen } from '@/components/merchant/cash/best-sellers-screen';

export const metadata: Metadata = { title: 'Barang terlaris' };

export default function Page() {
  return <BestSellersScreen />;
}

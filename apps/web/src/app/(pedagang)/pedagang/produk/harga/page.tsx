import type { Metadata } from 'next';
import { DailyPricesScreen } from '@/components/merchant/products/daily-prices-screen';

export const metadata: Metadata = { title: 'Harga hari ini' };

export default function Page() {
  return <DailyPricesScreen />;
}

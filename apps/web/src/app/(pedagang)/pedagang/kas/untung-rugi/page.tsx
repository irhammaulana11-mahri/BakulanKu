import type { Metadata } from 'next';
import { ProfitScreen } from '@/components/merchant/cash/profit-screen';

export const metadata: Metadata = { title: 'Untung rugi' };

export default function Page() {
  return <ProfitScreen />;
}

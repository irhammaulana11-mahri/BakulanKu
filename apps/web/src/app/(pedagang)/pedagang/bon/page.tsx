import type { Metadata } from 'next';
import { BonScreen } from '@/components/merchant/bon/bon-screen';

export const metadata: Metadata = { title: 'Bon pelanggan' };

export default function Page() {
  return <BonScreen />;
}

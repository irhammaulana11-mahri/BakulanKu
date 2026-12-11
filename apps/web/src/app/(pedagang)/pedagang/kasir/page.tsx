import type { Metadata } from 'next';
import { PosScreen } from '@/components/merchant/pos/pos-screen';

export const metadata: Metadata = { title: 'Kasir' };

export default function Page() {
  return <PosScreen />;
}

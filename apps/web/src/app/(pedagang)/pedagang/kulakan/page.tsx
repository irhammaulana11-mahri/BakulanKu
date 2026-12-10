import type { Metadata } from 'next';
import { PurchasingScreen } from '@/components/merchant/purchasing/purchasing-screen';

export const metadata: Metadata = { title: 'Kulakan' };

export default function Page() {
  return <PurchasingScreen />;
}

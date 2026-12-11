import type { Metadata } from 'next';
import { NewPurchaseScreen } from '@/components/merchant/purchasing/new-purchase-screen';

export const metadata: Metadata = { title: 'Catat Kulakan' };

export default function Page() {
  return <NewPurchaseScreen />;
}

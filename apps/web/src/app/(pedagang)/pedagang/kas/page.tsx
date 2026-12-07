import type { Metadata } from 'next';
import { CashScreen } from '@/components/merchant/cash/cash-screen';

export const metadata: Metadata = { title: 'Kas' };

export default function Page() {
  return <CashScreen />;
}

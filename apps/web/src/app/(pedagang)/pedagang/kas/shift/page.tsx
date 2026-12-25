import type { Metadata } from 'next';
import { ShiftHistoryScreen } from '@/components/merchant/cash/shift-history-screen';

export const metadata: Metadata = { title: 'Shift kasir' };

export default function Page() {
  return <ShiftHistoryScreen />;
}

import type { Metadata } from 'next';
import { MerchantDashboard } from '@/components/merchant/dashboard/dashboard-screen';

export const metadata: Metadata = { title: 'Dashboard Lapak' };

export default function Page() {
  return <MerchantDashboard />;
}

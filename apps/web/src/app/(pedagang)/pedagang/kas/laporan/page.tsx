import type { Metadata } from 'next';
import { CashReportScreen } from '@/components/merchant/cash/cash-report-screen';

export const metadata: Metadata = { title: 'Laporan kas' };

export default function Page() {
  return <CashReportScreen />;
}

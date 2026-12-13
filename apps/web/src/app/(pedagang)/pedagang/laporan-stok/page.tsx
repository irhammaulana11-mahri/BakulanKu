import type { Metadata } from 'next';
import { StockReportScreen } from '@/components/merchant/stock-report/stock-report-screen';

export const metadata: Metadata = { title: 'Laporan keluar masuk barang' };

export default function Page() {
  return <StockReportScreen />;
}

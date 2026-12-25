import type { Metadata } from 'next';
import { StockTransferScreen } from '@/components/merchant/stalls/stock-transfer-screen';

export const metadata: Metadata = { title: 'Stok semua lapak' };

export default function Page() {
  return <StockTransferScreen />;
}

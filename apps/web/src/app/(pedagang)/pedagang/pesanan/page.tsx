import type { Metadata } from 'next';
import { OrderBoard } from '@/components/merchant/orders/order-board';

export const metadata: Metadata = { title: 'Pesanan' };

export default function Page() {
  return <OrderBoard />;
}

import type { Metadata } from 'next';
import { OrderDetail } from '@/components/merchant/orders/order-detail';

export const metadata: Metadata = { title: 'Detail pesanan' };

export default async function Page({ params }: PageProps<'/pedagang/pesanan/[orderId]'>) {
  const { orderId } = await params;
  return <OrderDetail orderId={orderId} />;
}

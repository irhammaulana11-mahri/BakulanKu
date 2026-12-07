import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { OrderStatusView } from '@/components/buyer/order-status-view';

export const metadata: Metadata = {
  title: 'Status pesanan',
};

export default async function OrderStatusPage({ params }: { params: Promise<{ orderId: string }> }) {
  const parsed = z.uuid().safeParse((await params).orderId);
  if (!parsed.success) notFound();
  return <OrderStatusView orderId={parsed.data} />;
}

import type { Metadata } from 'next';
import { PosReceipt } from '@/components/merchant/pos/pos-receipt';

export const metadata: Metadata = { title: 'Struk' };

export default async function Page({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <PosReceipt orderId={orderId} />;
}

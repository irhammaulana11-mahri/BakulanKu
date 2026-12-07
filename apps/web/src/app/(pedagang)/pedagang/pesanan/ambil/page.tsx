import type { Metadata } from 'next';
import { PickupScreen } from '@/components/merchant/orders/pickup-screen';

export const metadata: Metadata = { title: 'Kode ambil' };

export default async function Page({ searchParams }: PageProps<'/pedagang/pesanan/ambil'>) {
  const { pesanan } = await searchParams;
  return <PickupScreen orderId={typeof pesanan === 'string' ? pesanan : undefined} />;
}

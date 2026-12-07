import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Pesanan saya' };

export default function Page() {
  return <Placeholder title="Pesanan saya" />;
}

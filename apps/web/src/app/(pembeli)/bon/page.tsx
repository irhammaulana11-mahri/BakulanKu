import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Bon saya' };

export default function Page() {
  return <Placeholder title="Bon saya" />;
}

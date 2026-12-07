import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Tidak ada sinyal' };

export default function Page() {
  return <Placeholder title="Tidak ada sinyal" />;
}

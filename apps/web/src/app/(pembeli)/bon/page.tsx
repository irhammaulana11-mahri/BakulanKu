import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Bon saya' };

export default function Page() {
  return <Placeholder
      title="Bon saya"
      note="Bon belum tersedia."
      back={{ href: '/', label: 'Kembali ke halaman awal' }}
    />;
}

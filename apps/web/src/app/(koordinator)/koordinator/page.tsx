import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Pedagang saya' };

export default function Page() {
  return <Placeholder
      title="Pedagang saya"
      note="Halaman koordinator belum tersedia."
      back={{ href: '/', label: 'Kembali ke halaman awal' }}
    />;
}

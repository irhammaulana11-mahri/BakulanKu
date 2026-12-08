import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Beranda' };

export default function Page() {
  return <Placeholder
      title="Beranda"
      note="Halaman ini belum tersedia. Buka link toko dari pedagang untuk memesan."
      back={{ href: '/', label: 'Kembali ke halaman awal' }}
    />;
}

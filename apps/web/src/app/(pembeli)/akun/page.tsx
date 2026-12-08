import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Akun' };

export default function Page() {
  return <Placeholder
      title="Akun"
      note="Halaman akun belum tersedia."
      back={{ href: '/', label: 'Kembali ke halaman awal' }}
    />;
}

import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Pesanan saya' };

export default function Page() {
  return <Placeholder
      title="Pesanan saya"
      note="Daftar pesanan belum tersedia. Buka link pesanan yang Anda terima lewat WhatsApp."
      back={{ href: '/', label: 'Kembali ke halaman awal' }}
    />;
}

import type { Metadata } from 'next';
import { Placeholder } from '@/components/placeholder';

export const metadata: Metadata = { title: 'Kasir' };

export default function Page() {
  return <Placeholder
      title="Kasir"
      note="Kasir belum tersedia. Untuk sekarang, kelola pesanan lewat halaman Pesanan."
      back={{ href: '/pedagang/pesanan', label: 'Kembali ke Pesanan' }}
    />;
}

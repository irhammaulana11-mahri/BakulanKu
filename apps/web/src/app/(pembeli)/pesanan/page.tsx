import type { Metadata } from 'next';
import { MyOrders } from './my-orders';

export const metadata: Metadata = { title: 'Pesanan saya' };

export default function Page() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 pt-8 pb-24">
      <h1 className="text-2xl font-extrabold">Pesanan saya</h1>
      <p className="text-sm text-muted-foreground">Pesanan yang sedang berjalan dan riwayat 30 hari terakhir untuk nomor WhatsApp Anda.</p>
      <MyOrders />
    </main>
  );
}

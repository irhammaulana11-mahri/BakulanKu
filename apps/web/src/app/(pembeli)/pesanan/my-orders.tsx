'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FoundOrderList } from '@/app/lacak/found-order-list';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, isLoginRequired } from '@/lib/api';
import { trackedHref } from '@/lib/buyer/track-order';
import { useLoad } from '@/lib/use-load';

/** "Pesanan saya": the orders of the number the buyer signed in with. Someone who is not signed in is offered the sign-in, or the lost-code way. */
export function MyOrders() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(() => api.request('myOrders'), 'my-orders');

  if (loading) return <StatusBlock kind="loading" title="Memuat pesanan Anda" />;
  if (isLoginRequired(error)) {
    return (
      <StatusBlock
        kind="empty"
        title="Masuk untuk melihat pesanan"
        description="Masuk dengan nomor WhatsApp yang dipakai saat memesan. Anda tidak wajib punya akun untuk memesan atau melacak pesanan."
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild size="lg"><Link href="/masuk?next=/pesanan">Masuk dengan WhatsApp</Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/lacak">Lacak tanpa masuk</Link></Button>
          </div>
        }
      />
    );
  }
  if (error || !data) {
    return <StatusBlock kind="error" title="Pesanan belum bisa dimuat" description={errorMessage(error)} action={<Button onClick={reload}>Coba lagi</Button>} />;
  }
  return <FoundOrderList headingLevel={2} orders={data.orders} onOpen={(order) => router.push(trackedHref(order))} />;
}

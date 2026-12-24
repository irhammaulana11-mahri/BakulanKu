'use client';

import { Medal } from 'lucide-react';
import Link from 'next/link';
import { BestSellerList } from '@/components/merchant/cash/best-sellers-screen';
import { api } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

/** The five best sellers of this month. Quiet when it cannot load: the dashboard is not held up by it. */
export function TopProductsCard() {
  const { store } = useMerchantStore();
  const today = todayIsoDate();
  const report = useLoad(
    (signal) => api.request('getBestSellers', {
      params: { storeId: store.storeId }, query: { from: `${today.slice(0, 8)}01`, to: today, limit: 5 }, signal,
    }),
    `${store.storeId}:${today}`,
  );
  if (report.error || !report.data) return null;

  return (
    <section aria-labelledby="terlaris-bulan-ini" className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="mb-3 flex items-center justify-between gap-3 border-b pb-3">
        <div className="flex items-center gap-2">
          <Medal aria-hidden className="size-4 text-primary-strong" />
          <h2 id="terlaris-bulan-ini" className="text-base font-extrabold">5 barang terlaris bulan ini</h2>
        </div>
        <Link href="/pedagang/kas/terlaris" className="inline-flex min-h-12 items-center text-sm font-bold text-primary-strong underline-offset-4 hover:underline">
          Lihat semua →
        </Link>
      </div>
      {report.data.items.length === 0
        ? <p className="text-sm text-muted-foreground">Belum ada penjualan selesai bulan ini.</p>
        : <BestSellerList report={report.data} />}
    </section>
  );
}

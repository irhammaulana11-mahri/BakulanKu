'use client';

import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { lowStockHeadline, lowStockLine } from '@/lib/merchant/low-stock';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

/** Goods that are empty or running low. Not shown when there is none, or when it cannot load: the dashboard is not held up by it. */
export function LowStockCard() {
  const { store } = useMerchantStore();
  const report = useLoad((signal) => api.request('getLowStock', { params: { storeId: store.storeId }, query: { limit: 5 }, signal }), store.storeId);
  const data = report.data;
  if (report.error || !data || data.emptyCount + data.lowCount === 0) return null;

  return (
    <section aria-labelledby="stok-menipis" className="rounded-2xl border border-primary/30 bg-primary-soft p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <AlertTriangle aria-hidden className="size-5 shrink-0 text-primary-strong" />
          <h2 id="stok-menipis" className="text-base font-extrabold">{lowStockHeadline(data)}</h2>
        </div>
        <Link href="/pedagang/produk?stok=perhatian" className="inline-flex min-h-12 shrink-0 items-center text-sm font-bold text-primary-strong underline-offset-4 hover:underline">
          Lihat semua →
        </Link>
      </div>
      <ul className="space-y-1.5 text-sm">
        {data.items.map((item) => (
          <li key={item.productId} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-semibold">{item.name}</span>
            <span className="shrink-0 text-muted-foreground">{lowStockLine(item)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

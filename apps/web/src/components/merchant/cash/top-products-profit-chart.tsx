'use client';

import { formatRupiah } from '@bakulanku/shared';
import { TrendingUp } from 'lucide-react';

export interface ProductProfitPoint {
  productName: string;
  sales: number;
  costOfGoods: number;
  profit: number;
}

/** Horizontal bar chart showing top 5 most profitable products. */
export function TopProductsProfitChart({ products }: { products: ProductProfitPoint[] }) {
  if (products.length === 0) return null;

  const topProducts = [...products].sort((a, b) => b.profit - a.profit).slice(0, 5);
  const maxAbsProfit = Math.max(1, ...topProducts.map((p) => Math.abs(p.profit)));

  return (
    <section aria-labelledby="top-produk-untung" className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-strong">
          <TrendingUp aria-hidden className="size-4" />
        </span>
        <div>
          <h2 id="top-produk-untung" className="text-base font-extrabold">
            5 Barang Paling Menguntungkan
          </h2>
          <p className="text-xs text-muted-foreground">Perbandingan untung bersih dan margin tiap barang unggulan.</p>
        </div>
      </div>

      <ul className="space-y-3">
        {topProducts.map((item) => {
          const widthPct = Math.max(6, Math.min(100, Math.round((Math.abs(item.profit) / maxAbsProfit) * 100)));
          const marginPct = item.sales > 0 ? Math.round((item.profit / item.sales) * 100) : 0;
          const isLoss = item.profit < 0;

          return (
            <li key={item.productName} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate font-bold">{item.productName}</span>
                <span className={isLoss ? 'shrink-0 font-extrabold tabular-nums text-primary-strong' : 'shrink-0 font-extrabold tabular-nums text-success-strong'}>
                  {formatRupiah(item.profit)}
                  <span className="ml-1.5 text-xs font-semibold text-muted-foreground">({marginPct}%)</span>
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface" aria-hidden>
                <div
                  className={isLoss ? 'h-full rounded-full bg-primary transition-all duration-300' : 'h-full rounded-full bg-success transition-all duration-300'}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

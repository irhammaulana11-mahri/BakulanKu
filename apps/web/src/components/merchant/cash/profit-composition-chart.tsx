'use client';

import { formatRupiah } from '@bakulanku/shared';
import { PieChart } from 'lucide-react';

/** Proportion row with horizontal progress bar and share percentage. */
export function ProportionRow({
  label,
  amount,
  total,
  barClassName,
}: {
  label: string;
  amount: number;
  total: number;
  barClassName: string;
}) {
  const pct = total > 0 ? Math.round((amount / total) * 100) : 0;
  const widthPct = total > 0 ? Math.max(4, Math.min(100, Math.round((amount / total) * 100))) : 0;

  return (
    <li className="space-y-1.5 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{label}</span>
        <span className="text-sm font-extrabold tabular-nums">
          {formatRupiah(amount)}
          <span className="ml-1.5 text-xs font-semibold text-muted-foreground">({pct}%)</span>
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface" aria-hidden>
        <div className={`h-full rounded-full transition-all duration-300 ${barClassName}`} style={{ width: `${widthPct}%` }} />
      </div>
    </li>
  );
}

/** Stacked composition bar breaking down sales into COGS, operating expenses, and net profit. */
export function ProfitCompositionChart({
  sales,
  costOfGoods,
  operatingExpenses,
  profit,
}: {
  sales: number;
  costOfGoods: number;
  operatingExpenses: number;
  profit: number;
}) {
  const positiveProfit = Math.max(0, profit);
  const denominator = Math.max(1, sales, costOfGoods + operatingExpenses + positiveProfit);

  const cogsPct = sales > 0 ? Math.round((costOfGoods / sales) * 100) : 0;
  const opexPct = sales > 0 ? Math.round((operatingExpenses / sales) * 100) : 0;
  const profitPct = sales > 0 ? Math.round((profit / sales) * 100) : 0;

  const cogsBar = Math.round((costOfGoods / denominator) * 100);
  const opexBar = Math.round((operatingExpenses / denominator) * 100);
  const profitBar = Math.max(0, 100 - cogsBar - opexBar);

  return (
    <section aria-labelledby="komposisi-untung-rugi" className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <PieChart aria-hidden className="size-4" />
          </span>
          <div>
            <h2 id="komposisi-untung-rugi" className="text-base font-extrabold sm:text-lg">
              Komposisi Penjualan ke Laba Bersih
            </h2>
            <p className="text-xs text-muted-foreground">
              Porsi modal barang, biaya operasional, dan sisa untung bersih dari penjualan.
            </p>
          </div>
        </div>
        <span
          className={
            profit < 0
              ? 'rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-strong'
              : 'rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success-strong'
          }
        >
          Margin bersih {profitPct}%
        </span>
      </div>

      <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-surface" role="img" aria-label="Komposisi penjualan">
        {sales <= 0 && costOfGoods <= 0 && operatingExpenses <= 0 ? (
          <div className="h-full w-full bg-surface" />
        ) : (
          <div className="flex h-full w-full gap-0.5">
            {cogsBar > 0 && <div className="h-full bg-chip transition-all duration-300" style={{ width: `${cogsBar}%` }} />}
            {opexBar > 0 && <div className="h-full bg-primary transition-all duration-300" style={{ width: `${opexBar}%` }} />}
            {positiveProfit > 0 && profitBar > 0 && (
              <div className="h-full bg-success transition-all duration-300" style={{ width: `${profitBar}%` }} />
            )}
          </div>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border/70 bg-surface p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <span className="size-2.5 rounded-full bg-chip" aria-hidden />
            Modal barang ({cogsPct}%)
          </div>
          <p className="mt-1 text-sm font-extrabold tabular-nums">{formatRupiah(costOfGoods)}</p>
        </div>
        <div className="rounded-xl border border-border/70 bg-surface p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <span className="size-2.5 rounded-full bg-primary" aria-hidden />
            Biaya operasional ({opexPct}%)
          </div>
          <p className="mt-1 text-sm font-extrabold tabular-nums">{formatRupiah(operatingExpenses)}</p>
        </div>
        <div className="rounded-xl border border-border/70 bg-surface p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <span className={profit < 0 ? 'size-2.5 rounded-full bg-primary-strong' : 'size-2.5 rounded-full bg-success'} aria-hidden />
            {profit < 0 ? 'Rugi bersih' : `Untung bersih (${profitPct}%)`}
          </div>
          <p className={profit < 0 ? 'mt-1 text-sm font-extrabold tabular-nums text-primary-strong' : 'mt-1 text-sm font-extrabold tabular-nums text-success-strong'}>
            {formatRupiah(profit)}
          </p>
        </div>
      </div>
    </section>
  );
}

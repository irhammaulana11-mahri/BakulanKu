'use client';

import { formatRupiah } from '@bakulanku/shared';
import { BarChart3, PieChart, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { formatCashDate } from '@/lib/merchant/cash';

function formatCompactRupiah(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    const val = (abs / 1_000_000_000).toFixed(abs % 1_000_000_000 === 0 ? 0 : 1).replace('.', ',');
    return `${sign}Rp${val} M`;
  }
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1).replace('.', ',');
    return `${sign}Rp${val} jt`;
  }
  if (abs >= 1_000) {
    const val = Math.round(abs / 1_000);
    return `${sign}Rp${val} rb`;
  }
  return `${sign}Rp${abs}`;
}

function shortDayLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${Number(parts[2])}/${Number(parts[1])}`;
}

export interface DailyCashPoint {
  date: string;
  moneyIn: number;
  moneyOut: number;
}

/** Grouped SVG column chart comparing daily money in vs money out. */
export function DailyCashFlowChart({ days }: { days: DailyCashPoint[] }) {
  const visibleDays = days.slice(-14);
  const [selectedDate, setSelectedDate] = useState<string | null>(
    visibleDays.at(-1)?.date ?? null,
  );

  if (visibleDays.length === 0) return null;

  const activeDay = visibleDays.find((d) => d.date === selectedDate) ?? visibleDays[visibleDays.length - 1];
  const max = Math.max(1, ...visibleDays.flatMap((d) => [d.moneyIn, d.moneyOut]));
  const chartHeight = 148;
  const topPad = 20;
  const leftPad = 64;
  const groupWidth = visibleDays.length <= 7 ? 74 : 48;
  const barWidth = visibleDays.length <= 7 ? 20 : 13;
  const innerGap = 4;
  const svgWidth = Math.max(460, leftPad + visibleDays.length * groupWidth + 20);

  return (
    <section aria-labelledby="grafik-arus-kas" className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <BarChart3 aria-hidden className="size-4" />
          </span>
          <div>
            <h2 id="grafik-arus-kas" className="text-base font-extrabold sm:text-lg">
              Grafik Arus Kas Harian
            </h2>
            <p className="text-xs text-muted-foreground">
              {days.length > 14
                ? `Menampilkan ${visibleDays.length} hari terakhir. Ketuk batang untuk lihat rincian.`
                : 'Perbandingan uang masuk dan keluar per hari. Ketuk batang untuk rincian.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-success" aria-hidden />
            Uang masuk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-primary" aria-hidden />
            Uang keluar
          </span>
        </div>
      </div>

      {activeDay && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface px-3.5 py-2.5 text-xs">
          <span className="font-bold text-foreground">{formatCashDate(activeDay.date)}</span>
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span className="font-bold text-success-strong">Masuk +{formatRupiah(activeDay.moneyIn)}</span>
            <span className="font-bold text-primary-strong">Keluar -{formatRupiah(activeDay.moneyOut)}</span>
          </div>
        </div>
      )}

      <div tabIndex={0} className="mt-4 overflow-x-auto pb-1 focus-visible:outline-2 focus-visible:outline-ring">
        <svg
          viewBox={`0 0 ${svgWidth} 205`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Grafik arus kas harian"
          className="h-52 w-full min-w-[440px]"
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = topPad + chartHeight * (1 - ratio);
            return (
              <g key={ratio}>
                <line
                  x1={leftPad}
                  y1={y}
                  x2={svgWidth - 12}
                  y2={y}
                  className="stroke-border"
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x={leftPad - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[11px] font-medium tabular-nums"
                >
                  {formatCompactRupiah(Math.round(max * ratio))}
                </text>
              </g>
            );
          })}

          {visibleDays.map((day, idx) => {
            const groupX = leftPad + 12 + idx * groupWidth;
            const pairWidth = barWidth * 2 + innerGap;
            const offset = Math.max(0, Math.round((groupWidth - pairWidth) / 2));
            const inX = groupX + offset;
            const outX = inX + barWidth + innerGap;

            const inH = day.moneyIn === 0 ? 3 : Math.max(8, Math.round((day.moneyIn / max) * (chartHeight - 6)));
            const outH = day.moneyOut === 0 ? 3 : Math.max(8, Math.round((day.moneyOut / max) * (chartHeight - 6)));
            const inY = topPad + chartHeight - inH;
            const outY = topPad + chartHeight - outH;
            const isSelected = activeDay?.date === day.date;

            return (
              <g
                key={day.date}
                onClick={() => setSelectedDate(day.date)}
                onMouseEnter={() => setSelectedDate(day.date)}
                className="cursor-pointer"
              >
                {isSelected && (
                  <rect
                    x={groupX + 2}
                    y={topPad - 4}
                    width={groupWidth - 4}
                    height={chartHeight + 8}
                    rx="8"
                    className="fill-surface"
                  />
                )}
                <rect
                  x={inX}
                  y={inY}
                  width={barWidth}
                  height={inH}
                  rx="4"
                  className="fill-success transition-all duration-200"
                />
                <rect
                  x={outX}
                  y={outY}
                  width={barWidth}
                  height={outH}
                  rx="4"
                  className="fill-primary transition-all duration-200"
                />
                <text
                  x={groupX + groupWidth / 2}
                  y={topPad + chartHeight + 20}
                  textAnchor="middle"
                  className={
                    isSelected
                      ? 'fill-foreground text-[11px] font-extrabold tabular-nums'
                      : 'fill-muted-foreground text-[11px] font-semibold tabular-nums'
                  }
                >
                  {shortDayLabel(day.date)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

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

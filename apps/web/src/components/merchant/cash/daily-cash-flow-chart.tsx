'use client';

import { formatRupiah } from '@bakulanku/shared';
import { BarChart3 } from 'lucide-react';
import { useState } from 'react';
import { formatCashDate } from '@/lib/merchant/cash';
import { formatCompactRupiah, shortDayLabel } from './cash-chart-format';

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

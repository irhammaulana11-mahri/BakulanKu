'use client';

import { BarChart3 } from 'lucide-react';

function shortDayLabel(isoDate: string): string {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${isoDate}T00:00:00Z`));
}

/** 7-day WIB column chart for daily platform counts (transactions or active stores). */
export function DailySeriesChart({
  headingId,
  title,
  subtitle,
  unitLabel,
  series,
  fillClass,
}: {
  headingId: string;
  title: string;
  subtitle: string;
  unitLabel: string;
  series: { date: string; value: number }[];
  fillClass: string;
}) {
  const max = Math.max(1, ...series.map((s) => s.value));
  const total = series.reduce((sum, s) => sum + s.value, 0);
  const chartHeight = 140;
  const topPad = 24;
  const barWidth = 32;
  const gap = 36;
  const startX = 58;

  return (
    <section aria-labelledby={headingId} className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <BarChart3 aria-hidden className="size-4" />
          </span>
          <div>
            <h2 id={headingId} className="text-lg font-extrabold">{title}</h2>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          7 hari: <strong className="tabular-nums text-foreground">{total.toLocaleString('id-ID')} {unitLabel}</strong>
        </span>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox="0 0 540 204"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={title}
          className="mx-auto h-52 w-full max-w-[540px]"
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = topPad + chartHeight * (1 - ratio);
            const tickVal = Math.round(max * ratio);
            return (
              <g key={ratio}>
                <line
                  x1="36"
                  y1={y}
                  x2="520"
                  y2={y}
                  className="stroke-border"
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x="28"
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[11px] font-medium tabular-nums"
                >
                  {tickVal}
                </text>
              </g>
            );
          })}

          {series.map((point, idx) => {
            const x = startX + idx * (barWidth + gap);
            const h = point.value === 0 ? 4 : Math.max(10, Math.round((point.value / max) * (chartHeight - 8)));
            const y = topPad + chartHeight - h;
            return (
              <g key={point.date}>
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={h}
                  rx="6"
                  className={`${fillClass} transition-all duration-300`}
                />
                <text
                  x={x + barWidth / 2}
                  y={y - 7}
                  textAnchor="middle"
                  className="fill-foreground text-xs font-extrabold tabular-nums"
                >
                  {point.value.toLocaleString('id-ID')}
                </text>
                <text
                  x={x + barWidth / 2}
                  y={topPad + chartHeight + 20}
                  textAnchor="middle"
                  className="fill-muted-foreground text-[11px] font-semibold"
                >
                  {shortDayLabel(point.date)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

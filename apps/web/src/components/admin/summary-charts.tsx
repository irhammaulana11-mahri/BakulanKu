'use client';

import { BarChart3 } from 'lucide-react';
import type { Summary } from './summary-shared';

/** Proportional SVG vertical column chart for daily registration flow on the Dashboard. */
export function RegistrationColumnChart({ reg }: { reg: Summary['registrations'] }) {
  const columns = [
    { label: 'Menunggu', value: reg.waiting, fillClass: 'fill-primary' },
    { label: 'Belum OTP', value: reg.waitingForCode, fillClass: 'fill-chip' },
    { label: 'Masuk', value: reg.receivedToday, fillClass: 'fill-primary-strong' },
    { label: 'Disetujui', value: reg.decidedToday.approved, fillClass: 'fill-success' },
    { label: 'Ditolak', value: reg.decidedToday.rejected, fillClass: 'fill-destructive' },
  ];
  const max = Math.max(1, ...columns.map((c) => c.value));
  const chartHeight = 148;
  const topPad = 24;
  const barWidth = 34;
  const gap = 62;
  const startX = 68;

  return (
    <section aria-labelledby="chart-pendaftaran" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <BarChart3 aria-hidden className="size-4" />
          </span>
          <div>
            <h2 id="chart-pendaftaran" className="text-lg font-extrabold">Grafik Pendaftaran Pedagang</h2>
            <p className="text-xs text-muted-foreground">Ringkasan antrean & keputusan hari ini (WIB)</p>
          </div>
        </div>
        <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          Masuk hari ini: <strong className="tabular-nums text-foreground">{reg.receivedToday}</strong>
        </span>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox="0 0 540 212"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Grafik batang aktivitas pendaftaran pedagang"
          className="mx-auto h-56 w-full max-w-[540px]"
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = topPad + chartHeight * (1 - ratio);
            const tickVal = Math.round(max * ratio);
            return (
              <g key={ratio}>
                <line
                  x1="36"
                  y1={y}
                  x2="516"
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

          {columns.map((col, idx) => {
            const x = startX + idx * (barWidth + gap);
            const h = col.value === 0 ? 4 : Math.max(12, Math.round((col.value / max) * (chartHeight - 8)));
            const y = topPad + chartHeight - h;
            return (
              <g key={col.label}>
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={h}
                  rx="6"
                  className={`${col.fillClass} transition-all duration-300`}
                />
                <text
                  x={x + barWidth / 2}
                  y={y - 7}
                  textAnchor="middle"
                  className="fill-foreground text-xs font-extrabold tabular-nums"
                >
                  {col.value}
                </text>
                <text
                  x={x + barWidth / 2}
                  y={topPad + chartHeight + 22}
                  textAnchor="middle"
                  className="fill-muted-foreground text-xs font-semibold"
                >
                  {col.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

export { PlanDistributionChart } from './plan-distribution-chart';
export { DailySeriesChart } from './daily-series-chart';

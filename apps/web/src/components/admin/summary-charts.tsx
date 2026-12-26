'use client';

import { PLAN_LABELS, type Plan } from '@bakulanku/shared';
import { BarChart3 } from 'lucide-react';
import Link from 'next/link';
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

/** SVG Donut Chart for store plan distribution using semantic theme tokens. */
export function PlanDistributionChart({ byPlan, total }: { byPlan: Record<Plan, number>; total: number }) {
  const plans: { key: Plan; label: string; strokeClass: string; dotClass: string }[] = [
    { key: 'pemula', label: PLAN_LABELS.pemula, strokeClass: 'stroke-chip', dotClass: 'bg-chip' },
    { key: 'pedagang', label: PLAN_LABELS.pedagang, strokeClass: 'stroke-primary', dotClass: 'bg-primary' },
    { key: 'juragan', label: PLAN_LABELS.juragan, strokeClass: 'stroke-success', dotClass: 'bg-success' },
  ];

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <section aria-labelledby="chart-paket" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="chart-paket" className="text-lg font-extrabold">Distribusi Paket Toko</h2>
          <p className="text-xs text-muted-foreground">Proporsi toko berdasarkan paket langganan</p>
        </div>
        <Link href="/admin/toko" className="inline-flex min-h-12 items-center text-xs font-bold text-primary-strong underline-offset-4 hover:underline">
          Daftar toko
        </Link>
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
        <div className="relative flex size-36 shrink-0 items-center justify-center">
          <svg viewBox="0 0 140 140" role="img" aria-label="Grafik distribusi paket toko" className="size-full -rotate-90">
            <circle cx="70" cy="70" r={radius} fill="none" strokeWidth="18" className="stroke-surface" />
            {total > 0 &&
              plans.map(({ key, strokeClass }) => {
                const count = byPlan[key];
                const dash = (count / total) * circumference;
                const currentOffset = offset;
                offset += dash;
                if (count === 0) return null;
                return (
                  <circle
                    key={key}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    strokeWidth="18"
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={-currentOffset}
                    className={`${strokeClass} transition-all duration-300`}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-extrabold tabular-nums">{total.toLocaleString('id-ID')}</span>
            <span className="text-xs text-muted-foreground">Total toko</span>
          </div>
        </div>

        <ul className="w-full space-y-2.5">
          {plans.map(({ key, label, dotClass }) => {
            const count = byPlan[key];
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <li key={key} className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-sm font-semibold">
                  <span aria-hidden className={`size-3 rounded-full ${dotClass}`} />
                  Paket {label}
                </span>
                <span className="text-sm font-extrabold tabular-nums">
                  {count.toLocaleString('id-ID')}{' '}
                  <span className="font-normal text-muted-foreground">({pct}%)</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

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

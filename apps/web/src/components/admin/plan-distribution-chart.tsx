'use client';

import { PLAN_LABELS, type Plan } from '@bakulanku/shared';
import Link from 'next/link';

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

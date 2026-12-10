import { ArrowRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';

export type StatTone = 'primary' | 'success' | 'warning' | 'neutral';

export interface AdminStatCardProps {
  icon: LucideIcon;
  label: string;
  value: number | string;
  hint?: string;
  tone?: StatTone;
  href?: string;
  actionLabel?: string;
}

const ICON_TONE: Record<StatTone, string> = {
  primary: 'bg-primary-soft text-primary-strong',
  success: 'bg-success-soft text-success-strong',
  warning: 'bg-primary-soft text-primary-strong',
  neutral: 'bg-chip text-foreground',
};

/**
 * Reusable Volt-style statistic widget card for all admin pages.
 */
export function AdminStatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'primary',
  href,
  actionLabel,
}: AdminStatCardProps) {
  const formatted = typeof value === 'number' ? value.toLocaleString('id-ID') : value;

  return (
    <div className="flex flex-col justify-between rounded-2xl border bg-card p-4 shadow-card transition-shadow duration-150 hover:shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums tracking-tight sm:text-3xl">{formatted}</p>
        </div>
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${ICON_TONE[tone]}`}>
          <Icon aria-hidden className="size-5" />
        </span>
      </div>

      {(hint || (href && actionLabel)) && (
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t pt-2.5">
          <span className="truncate text-xs text-muted-foreground">{hint ?? ''}</span>
          {href && actionLabel && (
            <Link
              href={href}
              className="inline-flex min-h-12 shrink-0 items-center gap-1 text-xs font-bold text-primary-strong underline-offset-4 hover:underline"
            >
              {actionLabel}
              <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

import { ArrowRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export type StatTone = 'primary' | 'success' | 'warning' | 'neutral';

export interface AdminStatCardProps {
  icon: LucideIcon;
  label: string;
  value: number | string;
  hint?: string;
  tone?: StatTone;
  href?: string;
  actionLabel?: string;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}

const ICON_TONE: Record<StatTone, string> = {
  primary: 'bg-primary-soft text-primary-strong',
  success: 'bg-success-soft text-success-strong',
  warning: 'bg-primary-soft text-primary-strong',
  neutral: 'bg-chip text-foreground',
};

/**
 * Reusable Volt-style statistic widget card for all admin and merchant pages.
 */
export function AdminStatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'primary',
  href,
  actionLabel,
  onClick,
  active = false,
  className,
}: AdminStatCardProps) {
  const formatted = typeof value === 'number' ? value.toLocaleString('id-ID') : value;

  const topContent = (
    <div className="flex items-start justify-between gap-2 sm:gap-3">
      <div className="min-w-0 flex-1">
        <p className="break-words text-[11px] font-semibold uppercase leading-snug tracking-wide text-muted-foreground sm:text-xs">{label}</p>
        <p className="mt-1 text-xl font-extrabold tabular-nums tracking-tight sm:mt-1.5 sm:text-2xl xl:text-3xl">{formatted}</p>
      </div>
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl sm:size-11 ${ICON_TONE[tone]}`}>
        <Icon aria-hidden className="size-4 sm:size-5" />
      </span>
    </div>
  );

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col justify-between rounded-2xl border bg-card p-3.5 shadow-card transition-[border-color,box-shadow] duration-150 sm:p-5',
        onClick && 'hover:shadow-sm',
        active && 'border-primary/50 ring-1 ring-primary/25',
        className,
      )}
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-pressed={active}
          className="min-h-12 w-full cursor-pointer rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {topContent}
        </button>
      ) : (
        topContent
      )}

      {(hint || (href && actionLabel)) && (
        <div className="mt-3 flex flex-col items-start gap-x-2 border-t pt-2.5 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between sm:mt-3.5">
          <span className="min-w-0 break-words text-[11px] text-muted-foreground sm:text-xs">{hint ?? ''}</span>
          {href && actionLabel && (
            <Link
              href={href}
              className="-my-4 inline-flex min-h-12 shrink-0 items-center gap-1 text-xs font-bold text-primary-strong underline-offset-4 hover:underline"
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

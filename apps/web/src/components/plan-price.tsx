'use client';

import type { Plan } from '@bakulanku/shared';
import { formatHelpPlanPrices, resolvePlanPrice, usePlanPrices } from '@/lib/use-plan-prices';
import { cn } from '@/lib/utils';

/**
 * Displays a plan's price from the admin-configured public endpoint (`GET /v1/plan-prices`).
 * Pemula is always free forever; paid plans show a neutral placeholder while loading to avoid layout shift.
 */
export function PlanPrice({
  plan,
  layout = 'inline',
  className,
}: {
  plan: Plan;
  layout?: 'inline' | 'stacked';
  className?: string;
}) {
  const state = usePlanPrices();
  const resolved = resolvePlanPrice(plan, state);

  if (layout === 'stacked') {
    if (resolved.status === 'loading') {
      return (
        <div className={cn('min-h-13', className)}>
          <span className="mx-auto block h-7 w-24 animate-pulse rounded-md bg-chip" aria-hidden />
          <span className="mx-auto mt-1 block h-4 w-16 animate-pulse rounded bg-chip" aria-hidden />
          <span className="sr-only">Memuat harga</span>
        </div>
      );
    }
    if (resolved.status === 'error') {
      return (
        <div className={cn('flex min-h-13 items-center justify-center', className)}>
          <span className="text-sm font-normal text-muted-foreground">{resolved.message}</span>
        </div>
      );
    }
    return (
      <div className={cn('min-h-13', className)}>
        <span className={resolved.isUnset ? 'block text-sm font-semibold text-muted-foreground' : 'block text-2xl font-extrabold tabular-nums'}>
          {resolved.primary}
        </span>
        {resolved.period && (
          <span className="block text-sm font-normal text-muted-foreground">{resolved.period}</span>
        )}
        {resolved.yearlyNote && (
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{resolved.yearlyNote}</span>
        )}
      </div>
    );
  }

  if (resolved.status === 'loading') {
    return (
      <div className={cn('min-h-8', className)}>
        <span className="inline-block h-7 w-28 animate-pulse rounded-md bg-chip align-middle" aria-hidden />
        <span className="sr-only">Memuat harga</span>
      </div>
    );
  }
  if (resolved.status === 'error') {
    return (
      <div className={cn('min-h-8', className)}>
        <span className="text-sm font-medium text-muted-foreground">{resolved.message}</span>
      </div>
    );
  }
  return (
    <div className={cn('min-h-8', className)}>
      <p className="leading-8">
        <span className={resolved.isUnset ? 'text-base font-semibold text-muted-foreground' : 'text-2xl font-extrabold tabular-nums'}>
          {resolved.primary}
        </span>
        {resolved.period && <span className="text-muted-foreground"> {resolved.period}</span>}
      </p>
      {resolved.yearlyNote && (
        <p className="mt-0.5 text-xs text-muted-foreground">{resolved.yearlyNote}</p>
      )}
    </div>
  );
}

/** Renders the paid-plan pricing sentence in the Help FAQ using the same cached price state. */
export function PlanPriceSentence() {
  const state = usePlanPrices();
  return <>{formatHelpPlanPrices(state)}</>;
}

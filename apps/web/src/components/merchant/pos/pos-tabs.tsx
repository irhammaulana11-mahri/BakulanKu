'use client';

import { Calculator, History } from 'lucide-react';
import { cn } from '@/lib/utils';

export type PosTab = 'kasir' | 'histori';

/** The two tabs of Kasir: the sale and the history of the day. */
export function PosTabs({
  tab, openBillCount, maxBills, todaySalesCount, onTabChange,
}: {
  tab: PosTab;
  openBillCount: number;
  maxBills: number;
  todaySalesCount: number | undefined;
  onTabChange: (tab: PosTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Menu kasir"
      className="mb-4 flex w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
    >
      {([
        { id: 'kasir', label: 'Kasir', icon: Calculator, badge: openBillCount > 0 ? `${openBillCount}/${maxBills} bill` : undefined },
        { id: 'histori', label: 'Histori Transaksi', icon: History, badge: todaySalesCount },
      ] as const).map(({ id, label, icon: Icon, badge }) => {
        const active = tab === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onTabChange(id)}
            className={cn(
              'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:flex-initial sm:text-sm',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              active
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-surface hover:text-foreground',
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
            {badge !== undefined && (typeof badge === 'string' || badge > 0) && (
              <span
                className={cn(
                  'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                  active ? 'bg-primary-foreground text-primary-strong' : 'bg-chip text-foreground',
                )}
              >
                {badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

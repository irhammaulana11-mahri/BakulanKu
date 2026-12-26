'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Check } from 'lucide-react';
import { type Order } from '@/lib/orders/board';
import { cn } from '@/lib/utils';

export function PickupOpenedOrder({ opened, checkedItems, onToggle }: {
  opened: Order;
  checkedItems: Record<string, boolean>;
  onToggle: (key: string) => void;
}) {
  return (
  <div className="overflow-hidden rounded-xl border border-primary/25 bg-surface/40">
    <div className="flex items-center justify-between gap-2 border-b border-primary/15 bg-primary-soft/60 px-4 py-2.5">
      <span className="text-sm font-extrabold text-primary-strong">
        {opened.buyerName} · {opened.code}
      </span>
      <span className="text-sm font-extrabold tabular-nums text-foreground">
        {formatRupiah(opened.finalTotal ?? 0)}
      </span>
    </div>
    <ul className="divide-y">
      {opened.items
        .filter((item) => item.status === 'tersedia')
        .map((item) => {
          const key = `${opened.id}:${item.id}`;
          const checked = Boolean(checkedItems[key]);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={checked}
                onClick={() => onToggle(key)}
                className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                      checked
                        ? 'border-success bg-success text-success-foreground'
                        : 'border-border bg-card text-transparent',
                    )}
                  >
                    <Check className="size-3.5" strokeWidth={2.6} />
                  </span>
                  <span className={cn('min-w-0 truncate text-xs font-semibold', checked && 'text-muted-foreground line-through')}>
                    <strong className="mr-1.5 font-extrabold tabular-nums text-foreground">
                      {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)}
                    </strong>
                    {item.productName}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-bold tabular-nums text-muted-foreground">
                  {formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}
                </span>
              </button>
            </li>
          );
        })}
    </ul>
  </div>
  );
}

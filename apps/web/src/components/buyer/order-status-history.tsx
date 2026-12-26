'use client';

import { formatOrderDateTime, type BuyerOrder } from '@/lib/buyer/order-status';
import { statusLabel } from './order-status-parts';

/** The steps the order went through, newest last and marked. */
export function OrderStatusHistory({ order, isDelivery }: { order: BuyerOrder; isDelivery: boolean }) {
  return (
    <section aria-labelledby="history-heading" className="rounded-2xl border bg-card p-5 shadow-card">
      <h2 id="history-heading" className="mb-4 border-b pb-3 text-base font-extrabold">Riwayat pesanan</h2>
      <ol aria-label="Riwayat pesanan" className="flex flex-col">
        {order.history.map((entry, index) => {
          const isLatest = index === order.history.length - 1;
          return (
            <li key={`${entry.status}-${entry.at}-${index}`} className="relative flex items-start gap-3 pb-4 last:pb-0">
              {!isLatest && (
                <span aria-hidden className="absolute top-4 bottom-0 left-1.5 w-0.5 bg-border" />
              )}
              <span
                aria-hidden
                className={
                  isLatest
                    ? 'relative mt-1.5 size-3.5 shrink-0 rounded-full bg-primary ring-4 ring-primary-soft'
                    : 'relative mt-1.5 size-3.5 shrink-0 rounded-full bg-muted-foreground/50'
                }
              />
              <div className="min-w-0 flex-1">
                <p className={isLatest ? 'text-sm font-bold text-foreground' : 'text-sm font-semibold text-muted-foreground'}>
                  {statusLabel(entry.status, isDelivery)}
                </p>
                <p className="text-xs text-muted-foreground">{formatOrderDateTime(entry.at)}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

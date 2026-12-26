'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Clock, Phone } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { itemsSummary, orderChip, sourceLabel, type Order } from '@/lib/orders/board';
import { OrderActionButton, RowQuickActions } from './order-actions';
import { initials, pickupLabel } from './order-board-shared';

export function OrderCard({ order, onChanged, onPreview }: {
  order: Order;
  onChanged: (result?: Order, message?: string) => void;
  onPreview: (order: Order) => void;
}) {
  const [error, setError] = useState('');
  const chip = orderChip(order);
  const time = new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const total = order.finalTotal ?? order.estimatedTotal;

  return (
    <li className="flex flex-col gap-3.5 rounded-2xl border bg-card p-4 shadow-card">
      <button
        type="button"
        onClick={() => onPreview(order)}
        className="flex min-h-12 w-full cursor-pointer flex-col gap-3 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="inline-flex shrink-0 items-center rounded-md bg-primary-soft px-2 py-0.5 text-xs font-extrabold tracking-wide whitespace-nowrap text-primary-strong tabular-nums">
            {order.code}
          </span>
          <Badge tone={chip.tone} className="shrink-0 whitespace-nowrap">{chip.label}</Badge>
        </span>

        <span className="flex w-full min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong"
          >
            {initials(order.buyerName)}
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block text-base font-extrabold text-foreground break-words">{order.buyerName}</strong>
            {order.buyerPhone && order.buyerPhone !== '-' && (
              <span className="mt-0.5 inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                <Phone aria-hidden className="size-3 shrink-0" />
                <span>{order.buyerPhone}</span>
              </span>
            )}
          </span>
        </span>

        {(order.parent || order.addOns.length > 0) && (
          <span className="flex flex-wrap items-center gap-1.5">
            {order.parent && <Badge tone="neutral">Tambahan untuk {order.parent.code}</Badge>}
            {order.addOns.length > 0 && <Badge tone="neutral">{order.addOns.length} tambahan</Badge>}
          </span>
        )}

        <span className="rounded-xl bg-surface/80 px-3 py-2.5 text-sm leading-relaxed text-foreground">
          {itemsSummary(order.items)}
        </span>

        <span className="flex w-full flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Clock aria-hidden className="size-3.5 text-primary-strong" />
              <span className="capitalize">{pickupLabel(order)}</span>
            </span>
            <span className="tabular-nums">{sourceLabel(order.source)} · {time}</span>
          </span>
          <span className="text-right">
            <span className="block text-[11px] font-semibold text-muted-foreground">
              {order.finalTotal === null ? 'Perkiraan' : 'Total'}
            </span>
            <span className="text-xl font-extrabold tabular-nums text-foreground">
              {formatRupiah(total)}
            </span>
          </span>
        </span>
      </button>
      <div className="flex flex-col gap-2 border-t pt-3">
        <div className="w-full empty:hidden [&>*]:w-full">
          <OrderActionButton order={order} onChanged={onChanged} onError={setError} />
        </div>
        <div className="flex items-center justify-end gap-2">
          <RowQuickActions order={order} />
        </div>
      </div>
      <FormError message={error} />
    </li>
  );
}

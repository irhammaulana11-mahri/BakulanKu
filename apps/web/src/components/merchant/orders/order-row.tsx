'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Clock } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { itemsSummary, orderChip, sourceLabel, type Order } from '@/lib/orders/board';
import { OrderActionButton, RowQuickActions } from './order-actions';
import { initials, pickupLabel } from './order-board-shared';

export function OrderRow({ order, onChanged, onPreview }: {
  order: Order;
  onChanged: (result?: Order, message?: string) => void;
  onPreview: (order: Order) => void;
}) {
  const [error, setError] = useState('');
  const chip = orderChip(order);
  const time = new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <tr onClick={() => onPreview(order)} className="cursor-pointer transition-colors hover:bg-surface/80">
        <td className="px-4 py-3">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onPreview(order);
            }}
            className="flex cursor-pointer items-center gap-3 rounded-lg text-left font-bold focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong">
              {initials(order.buyerName)}
            </span>
            <span className="min-w-0">
              <span className="block">{order.buyerName}</span>
              <span className="block text-xs font-normal tabular-nums text-muted-foreground">
                <span className="font-bold text-primary-strong">{order.code}</span>
                {order.buyerPhone && order.buyerPhone !== '-' && <> · {order.buyerPhone}</>}
              </span>
              {order.parent && (
                <span className="block text-xs font-semibold text-primary-strong">Tambahan untuk {order.parent.code}</span>
              )}
              {order.addOns.length > 0 && (
                <span className="block text-xs font-semibold text-muted-foreground">{order.addOns.length} pesanan tambahan</span>
              )}
            </span>
          </button>
        </td>
        <td className="px-4 py-3 text-sm whitespace-nowrap">
          <span className="block font-semibold text-foreground">{sourceLabel(order.source)} · {time}</span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground capitalize">
            <Clock aria-hidden className="size-3 text-primary-strong" />
            {pickupLabel(order)}
          </span>
        </td>
        <td className="max-w-xs px-4 py-3 text-sm text-muted-foreground">
          <span className="line-clamp-2">{itemsSummary(order.items)}</span>
        </td>
        <td className="px-4 py-3 whitespace-nowrap">
          <Badge tone={chip.tone}>{chip.label}</Badge>
        </td>
        <td className="px-4 py-3 text-base font-extrabold tabular-nums whitespace-nowrap text-foreground">
          {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
        </td>
        <td className="px-4 py-3 text-right" onClick={(event) => event.stopPropagation()}>
          <div className="inline-flex items-center justify-end gap-2">
            <OrderActionButton compact order={order} onChanged={onChanged} onError={setError} />
            <RowQuickActions order={order} />
          </div>
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={6} className="px-4 pb-3">
            <FormError message={error} />
          </td>
        </tr>
      )}
    </>
  );
}

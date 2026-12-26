'use client';

import { formatQuantity, type apiSchema } from '@bakulanku/shared';
import { Banknote, QrCode as QrIcon } from 'lucide-react';
import type { z } from 'zod';
import { type Order } from '@/lib/orders/board';

export type Channel = z.input<typeof apiSchema.pickupBody>['paymentChannel'];
export const CHANNELS: { value: Channel; label: string; icon: typeof Banknote }[] = [
  { value: 'tunai', label: 'Tunai', icon: Banknote },
  { value: 'qris_di_lapak', label: 'QRIS di lapak', icon: QrIcon },
];
export const BACK = '/pedagang/pesanan';

export function CompactOrderItems({ items }: { items: Order['items'] }) {
  const active = items.filter((item) => item.status === 'tersedia');
  const shown = active.slice(0, 2);
  const rest = active.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((item) => (
        <span
          key={item.id}
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface/70 px-2 py-0.5 text-xs font-medium text-foreground"
        >
          <strong className="font-bold tabular-nums">
            {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)}
          </strong>
          <span className="max-w-36 truncate">{item.productName}</span>
        </span>
      ))}
      {rest > 0 && (
        <span className="rounded-lg bg-chip px-2 py-0.5 text-xs font-bold text-muted-foreground">
          +{rest} lainnya
        </span>
      )}
    </div>
  );
}

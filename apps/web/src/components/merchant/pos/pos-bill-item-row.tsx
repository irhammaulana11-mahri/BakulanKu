'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { PosBill } from '@/lib/pos/bill';
import { cn } from '@/lib/utils';

/** One line of an open bill, with the two-step "cancel this line" control. */
export function PosBillItemRow({ item, confirming, busy, anyCancelling, onAskCancel, onKeep, onConfirm }: {
  item: PosBill['items'][number];
  confirming: boolean;
  busy: boolean;
  /** Some line of this bill is being cancelled: the other buttons wait. */
  anyCancelling: boolean;
  onAskCancel: () => void;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const cancelled = item.status === 'dibatalkan';

  return (
    <li className="space-y-2.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className={cn('font-bold break-words text-foreground', cancelled && 'text-muted-foreground line-through')}>
              {item.productName}
            </p>
            {cancelled && <Badge tone="neutral">Dibatalkan</Badge>}
          </div>
          <p className={cn('text-xs text-muted-foreground', cancelled && 'line-through')}>
            {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)} × {formatRupiah(item.unitPrice)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <p className={cn('font-extrabold tabular-nums text-foreground', cancelled && 'text-muted-foreground line-through')}>
            {formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}
          </p>
          {!cancelled && !confirming && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={anyCancelling}
              aria-label={`Batalkan ${item.productName}`}
              title={`Batalkan ${item.productName}`}
              onClick={onAskCancel}
              className="size-12 border-border bg-card text-destructive hover:bg-surface"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {confirming && (
        <div className="flex flex-col gap-2 rounded-xl border border-primary/25 bg-primary-soft/50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-bold text-foreground">Batalkan baris ini?</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={busy}
              onClick={onKeep}
              className="flex-1 sm:flex-initial"
            >
              Tidak
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="lg"
              loading={busy}
              disabled={busy}
              onClick={onConfirm}
              className="flex-1 sm:flex-initial"
            >
              Ya, batalkan
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

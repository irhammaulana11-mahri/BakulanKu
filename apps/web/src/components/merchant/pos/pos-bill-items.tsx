'use client';

import { formatRupiah } from '@bakulanku/shared';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { billErrorMessage, type PosBill } from '@/lib/pos/bill';
import { PosBillItemRow } from './pos-bill-item-row';

/** The detail step of an open bill: the running total, any error, and every line with its cancel control. */
export function PosBillItems({ bill, total, activeCount, yesterday, itemError, itemNeedsReload, confirmItemId, cancellingItemId, onAskCancel, onKeep, onConfirm, onReload }: {
  bill: PosBill;
  total: number;
  /** Lines that are not cancelled. */
  activeCount: number;
  yesterday: boolean;
  itemError: unknown;
  /** The error means the list on screen is out of date. */
  itemNeedsReload: boolean;
  confirmItemId: string | null;
  cancellingItemId: string | null;
  onAskCancel: (itemId: string) => void;
  onKeep: () => void;
  onConfirm: (itemId: string) => void;
  onReload: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between rounded-2xl border border-border bg-surface/70 px-4 py-3.5">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Total sementara</p>
          <p className="text-2xl font-bold tabular-nums text-foreground">{formatRupiah(total)}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {yesterday && <Badge tone="warning">Dari kemarin</Badge>}
          <Badge tone="neutral">{activeCount} barang</Badge>
        </div>
      </div>

      {itemError !== null && (
        <div className="space-y-2">
          <FormError message={billErrorMessage(itemError)} />
          {itemNeedsReload && (
            <Button type="button" variant="outline" size="lg" className="w-full" onClick={onReload}>
              Muat ulang daftar bill
            </Button>
          )}
        </div>
      )}

      {activeCount === 0 && (
        <p role="status" className="rounded-xl border border-primary/25 bg-primary-soft/60 p-3.5 text-sm font-semibold text-primary-strong">
          Semua barang di bill ini sudah dibatalkan. Tambahkan barang baru atau batalkan bill.
        </p>
      )}

      <ul className="divide-y rounded-2xl border border-border bg-card">
        {bill.items.map((item) => (
          <PosBillItemRow
            key={item.id}
            item={item}
            confirming={confirmItemId === item.id}
            busy={cancellingItemId === item.id}
            anyCancelling={cancellingItemId !== null}
            onAskCancel={() => onAskCancel(item.id)}
            onKeep={onKeep}
            onConfirm={() => onConfirm(item.id)}
          />
        ))}
      </ul>
    </div>
  );
}

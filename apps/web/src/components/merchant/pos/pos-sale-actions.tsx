'use client';

import { Ban, Printer } from 'lucide-react';
import { IconTip } from '@/components/merchant/icon-tip';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isWithinVoidWindow, paidTimestamp, type SaleItem } from './pos-history-shared';

/** The print and cancel buttons of one sale. Cancelling is for those who may, within ten minutes of payment. */
export function SaleActions({ sale, canVoid, onPreview, onVoid }: {
  sale: SaleItem;
  canVoid: boolean;
  onPreview: (sale: SaleItem) => void;
  onVoid: (saleId: string) => void;
}) {
  const isCompleted = sale.status === 'selesai';
  const voidAllowed = canVoid && isCompleted && isWithinVoidWindow(paidTimestamp(sale));
  const sizeClass = 'size-12';
  const cancelTip = voidAllowed
    ? 'Batalkan transaksi'
    : 'Batas pembatalan 10 menit sudah lewat';

  return (
    <div className="inline-flex items-center justify-end gap-1.5">
      <IconTip label="Cetak struk">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onPreview(sale)}
          aria-label={`Lihat dan cetak struk #${sale.number}`}
          title="Cetak struk"
          className={cn(sizeClass, 'border border-border bg-card text-foreground hover:bg-surface')}
        >
          <Printer aria-hidden className="size-4 text-primary-strong" />
        </Button>
      </IconTip>
      {canVoid && isCompleted && (
        <IconTip label={cancelTip}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={!voidAllowed}
            onClick={() => onVoid(sale.id)}
            aria-label={`Batalkan transaksi #${sale.number}`}
            title={cancelTip}
            className={cn(
              sizeClass,
              'border border-border bg-card text-destructive hover:bg-surface disabled:text-muted-foreground',
            )}
          >
            <Ban aria-hidden className="size-4" />
          </Button>
        </IconTip>
      )}
    </div>
  );
}

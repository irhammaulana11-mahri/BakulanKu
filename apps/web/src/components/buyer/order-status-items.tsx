'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Check, X } from 'lucide-react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { displayedItemQuantity, type BuyerOrder, groupOrderItems } from '@/lib/buyer/order-status';

/** The lines of the order. A substitute the merchant offers shows under its line, with buttons to accept or refuse. */
export function OrderStatusItems({ order, grouped, hydrated, answering, refreshing, actionError, onAnswer }: {
  order: BuyerOrder;
  grouped: NonNullable<ReturnType<typeof groupOrderItems>>;
  hydrated: boolean;
  answering: { id: string; approve: boolean } | null;
  refreshing: boolean;
  actionError: { itemId: string; error: unknown } | null;
  onAnswer: (substituteItemId: string, approve: boolean) => void;
}) {
  return (
    <section aria-labelledby="items-heading" className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="flex items-center justify-between gap-2 border-b bg-card px-5 py-4">
        <h2 id="items-heading" className="text-base font-extrabold">Rincian barang</h2>
        <span className="text-xs font-semibold text-muted-foreground">{grouped.lines.length} item</span>
      </div>

      <ul className="divide-y">
        {grouped.lines.map(({ item, substitute }) => {
          const qtyText = formatQuantity(displayedItemQuantity(item), item.unit);
          const subtotal = item.finalSubtotal ?? item.estimatedSubtotal;
          const isPendingSub = substitute?.approval === 'menunggu' && order.status === 'konfirmasi_harga';
          const subError = substitute && actionError?.itemId === substitute.id ? actionError.error : null;

          return (
            <li key={item.id} className="p-4 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold leading-snug text-foreground">{item.productName}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {qtyText} · {formatRupiah(item.unitPrice)} / {item.unit}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {item.status === 'habis' ? (
                    <Badge tone="warning">Habis</Badge>
                  ) : item.status === 'diganti' ? (
                    <Badge tone="warning">Diganti</Badge>
                  ) : (
                    <span className="text-sm font-extrabold tabular-nums sm:text-base">{formatRupiah(subtotal)}</span>
                  )}
                </div>
              </div>

              {substitute && (
                <div className="mt-3 rounded-xl border bg-surface/70 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-primary-strong">
                        Tawaran pengganti
                      </p>
                      <p className="mt-0.5 text-sm font-bold">{substitute.productName}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatQuantity(displayedItemQuantity(substitute), substitute.unit)} ·{' '}
                        {formatRupiah(substitute.unitPrice)} / {substitute.unit}
                      </p>
                    </div>
                    <span className="text-sm font-extrabold tabular-nums">
                      {substitute.approval === 'ditolak'
                        ? formatRupiah(0)
                        : formatRupiah(substitute.finalSubtotal ?? substitute.estimatedSubtotal)}
                    </span>
                  </div>

                  {substitute.approval === 'disetujui' && (
                    <Badge tone="success" className="mt-2">Pengganti disetujui</Badge>
                  )}
                  {substitute.approval === 'ditolak' && (
                    <Badge tone="neutral" className="mt-2">Pengganti ditolak</Badge>
                  )}

                  {subError ? <div className="mt-2"><FormError message={errorMessage(subError)} /></div> : null}

                  {isPendingSub && (
                    <div className="mt-3 flex flex-col gap-2">
                      <div className="grid grid-cols-2 gap-2.5">
                        <Button
                          type="button"
                          variant="ghost"
                          className="border border-border bg-card text-sm text-foreground hover:bg-surface"
                          disabled={!hydrated || answering !== null || refreshing}
                          loading={answering?.id === substitute.id && !answering.approve}
                          onClick={() => void onAnswer(substitute.id, false)}
                        >
                          <X aria-hidden className="size-4" />
                          Tolak
                        </Button>
                        <Button
                          type="button"
                          variant="success"
                          className="text-sm"
                          disabled={!hydrated || answering !== null || refreshing}
                          loading={answering?.id === substitute.id && answering.approve}
                          onClick={() => void onAnswer(substitute.id, true)}
                        >
                          <Check aria-hidden className="size-4" />
                          Setuju ganti
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Menolak pengganti berarti barang ini tidak jadi dibeli.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

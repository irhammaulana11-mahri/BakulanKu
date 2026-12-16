'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Clock, Plus, ReceiptText } from 'lucide-react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { activeBillItems, BILL_FULL_MESSAGE, billDisplayTotal, formatBillAge, isBillFromYesterday, type PosBill } from '@/lib/pos/bill';

/** List of open Kasir bills with capacity indicator ("n dari 5") and "Bill baru" action. */
export function PosBills({
  bills,
  max,
  loading,
  error,
  onRetry,
  onNewBill,
  onSelectBill,
}: {
  bills: readonly PosBill[];
  max: number;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onNewBill: () => void;
  onSelectBill: (bill: PosBill) => void;
}) {
  const isFull = bills.length >= max;

  if (error) {
    return <ErrorBlock error={error} onRetry={onRetry} retrying={loading} />;
  }

  if (loading && bills.length === 0) {
    return <StatusBlock kind="loading" title="Memuat bill terbuka…" />;
  }

  return (
    <section aria-label="Daftar bill terbuka" className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-extrabold text-foreground">Bill terbuka</h2>
            <Badge tone={isFull ? 'warning' : 'neutral'} className="tabular-nums">
              {bills.length} dari {max}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {isFull
              ? (max === 5 ? BILL_FULL_MESSAGE : `Bill terbuka sudah ${max}. Bayar atau batalkan salah satu dulu.`)
              : 'Catat pesanan pelanggan yang masih menambah barang, lalu bayar di akhir.'}
          </p>
        </div>
        <Button
          type="button"
          size="lg"
          disabled={isFull}
          onClick={onNewBill}
          className="w-full shrink-0 sm:w-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          Bill baru
        </Button>
      </div>

      {bills.length === 0 ? (
        <StatusBlock
          kind="empty"
          title="Belum ada bill terbuka"
          description="Tekan Bill baru untuk mencatat pesanan pelanggan yang belum langsung membayar."
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {bills.map((bill) => {
            const activeCount = activeBillItems(bill).length;
            const total = billDisplayTotal(bill);
            const yesterday = isBillFromYesterday(bill.createdAt);

            return (
              <li key={bill.id}>
                <button
                  type="button"
                  onClick={() => onSelectBill(bill)}
                  className="flex min-h-24 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-card transition-colors hover:border-primary/40 hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-base font-extrabold text-foreground">
                        <ReceiptText className="size-4 shrink-0 text-primary-strong" aria-hidden="true" />
                        <span className="truncate">{bill.buyerName}</span>
                      </span>
                      <span className="text-xs font-bold tabular-nums text-muted-foreground">#{bill.number}</span>
                      {yesterday && <Badge tone="warning">Dari kemarin</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>{activeCount} barang</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {formatBillAge(bill.createdAt)}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-semibold text-muted-foreground">Total sementara</p>
                    <p className="text-lg font-extrabold tabular-nums text-foreground">{formatRupiah(total)}</p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

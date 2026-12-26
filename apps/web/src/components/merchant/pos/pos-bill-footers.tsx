'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Plus, ReceiptText } from 'lucide-react';
import Link from 'next/link';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ReceiptPrintActions } from '@/components/merchant/thermal-receipt';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import { billErrorMessage } from '@/lib/pos/bill';
import type { PaidBill } from './pos-bill-steps';

/** Footer once the bill is paid: close, print, and the receipt page. */
export function PosBillReceiptFooter({ order, storeId, storeName, storeMeta, onPrintError, onClose }: {
  order: PaidBill;
  storeId: string;
  storeName: string;
  storeMeta: ReceiptStoreMeta;
  onPrintError: (message: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      <Button
        type="button"
        size="lg"
        className="w-full"
        onClick={onClose}
      >
        Tutup
      </Button>
      <ReceiptPrintActions
        order={order}
        storeId={storeId}
        storeName={storeName}
        storeMeta={storeMeta}
        onError={onPrintError}
      />
      <Link
        href={`/pedagang/kasir/struk/${order.id}`}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground transition-colors hover:bg-surface"
      >
        <ReceiptText className="mr-2 size-4" aria-hidden="true" />
        Lihat halaman struk
      </Link>
    </div>
  );
}

/** Footer of the payment step: the error, the pay button, and the way back. */
export function PosBillPayFooter({ failure, needsReload, refreshing, paying, blocked, total, onReload, onPay, onBack }: {
  failure: unknown;
  /** The error means the list on screen is out of date. */
  needsReload: boolean;
  /** The bill is being fetched again for its newest total. */
  refreshing: boolean;
  paying: boolean;
  /** Nothing to pay yet: no lines, not enough money, or no customer for a bon. */
  blocked: boolean;
  total: number;
  onReload: () => void;
  onPay: () => void;
  onBack: () => void;
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      {failure !== null && (
        <div className="space-y-2">
          <FormError message={billErrorMessage(failure)} />
          {needsReload && (
            <Button type="button" variant="outline" size="lg" className="w-full" onClick={onReload}>
              Muat ulang daftar bill
            </Button>
          )}
        </div>
      )}
      <Button
        type="button"
        size="lg"
        className="w-full"
        loading={paying || refreshing}
        disabled={blocked}
        onClick={onPay}
      >
        {refreshing ? 'Memuat total terbaru…' : `Selesai bayar · ${formatRupiah(total)}`}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        disabled={paying}
        onClick={onBack}
      >
        Kembali ke rincian
      </Button>
    </div>
  );
}

/** Footer of the detail step: add items, go to payment, or cancel the whole bill. */
export function PosBillDetailFooter({ busy, hasBill, activeCount, total, onAddItems, onPay, onCancelBill }: {
  /** A line is being cancelled: the buttons wait. */
  busy: boolean;
  hasBill: boolean;
  activeCount: number;
  total: number;
  onAddItems: () => void;
  onPay: () => void;
  onCancelBill: () => void;
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={busy || !hasBill}
          onClick={onAddItems}
        >
          <Plus className="size-4" aria-hidden="true" />
          Tambah barang
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={activeCount === 0 || busy}
          onClick={onPay}
        >
          Bayar · {formatRupiah(total)}
        </Button>
      </div>
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={busy}
        className="w-full border border-border bg-card text-destructive hover:bg-surface"
        onClick={onCancelBill}
      >
        Batalkan bill
      </Button>
    </div>
  );
}

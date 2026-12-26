'use client';

import { formatRupiah } from '@bakulanku/shared';
import { ReceiptText, ShoppingBasket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { billDisplayTotal, type PosBill } from '@/lib/pos/bill';
import { useSay } from '../merchant-store';

/** On phones and tablets: the sticky bar with the total and the way to pay or save. */
export function PosMobileCartBar({
  activeBill, count, total, savingBillDraft, onOpenBill, onSaveAdditions, onPay, onSaveToBill,
}: {
  activeBill: PosBill | null;
  count: number;
  total: number;
  savingBillDraft: boolean;
  onOpenBill: (billId: string) => void;
  onSaveAdditions: () => void | Promise<void>;
  onPay: () => void;
  onSaveToBill: () => void;
}) {
  const say = useSay();
  return (
    activeBill ? (
      <div className="sticky bottom-16 z-10 mt-4 rounded-2xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur lg:hidden">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <span className="truncate text-xs font-semibold text-muted-foreground">
            Bill {activeBill.buyerName} (#{activeBill.number})
          </span>
          <span className="shrink-0 text-xl font-extrabold tracking-tight tabular-nums text-foreground">
            {formatRupiah(billDisplayTotal(activeBill) + total)}
          </span>
        </div>
        {count > 0 ? (
          <Button
            size="lg"
            loading={savingBillDraft}
            disabled={savingBillDraft}
            onClick={() => void onSaveAdditions()}
            className="w-full justify-between rounded-xl px-4 shadow-sm"
          >
            <span>Simpan tambahan ke {activeBill.buyerName}</span>
            <span className="tabular-nums">{count} item</span>
          </Button>
        ) : (
          <Button
            size="lg"
            onClick={() => onOpenBill(activeBill.id)}
            className="w-full justify-between rounded-xl px-4 shadow-sm"
          >
            <span className="inline-flex items-center gap-2">
              <ReceiptText aria-hidden className="size-4" />
              <span>{activeBill.buyerName}</span>
            </span>
            <span className="tabular-nums">Bayar · {formatRupiah(billDisplayTotal(activeBill))}</span>
          </Button>
        )}
      </div>
    ) : count > 0 ? (
      <div className="sticky bottom-16 z-10 mt-4 rounded-2xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur lg:hidden">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-muted-foreground">{say(`${count} jenis barang`)}</span>
          <span className="text-xl font-extrabold tracking-tight tabular-nums text-foreground">
            {formatRupiah(total)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="lg"
            className="min-h-14 flex-1 justify-between gap-2 rounded-xl px-4 shadow-sm"
            onClick={onPay}
          >
            <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-bold">
              <ShoppingBasket aria-hidden className="size-4 shrink-0" />
              <span>Bayar</span>
            </span>
            <span className="shrink-0 whitespace-nowrap text-base font-extrabold tabular-nums">
              {formatRupiah(total)}
            </span>
            <span className="sr-only">, {count} jenis</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onSaveToBill}
            className="min-h-14 shrink-0 gap-1.5 rounded-xl border border-border bg-card px-3.5 text-sm font-bold text-foreground hover:bg-surface"
          >
            <ReceiptText aria-hidden className="size-4 text-primary-strong" />
            Bill
          </Button>
        </div>
      </div>
    ) : null
  );
}

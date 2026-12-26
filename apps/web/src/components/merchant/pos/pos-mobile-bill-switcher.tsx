'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Plus } from 'lucide-react';
import { billDisplayTotal, type PosBill } from '@/lib/pos/bill';

/** On phones and tablets: pick the sale or open bill, or start a new bill. */
export function PosMobileBillSwitcher({
  openBills, maxBills, billsFull, activeBillId, activeBill, saleLineCount, onSelectBill, onNewBill, onOpenBill,
}: {
  openBills: PosBill[];
  maxBills: number;
  billsFull: boolean;
  activeBillId: string | null;
  activeBill: PosBill | null;
  saleLineCount: number;
  onSelectBill: (billId: string | null) => void;
  onNewBill: () => void;
  onOpenBill: (billId: string) => void;
}) {
  return (
    <div className="mb-4 rounded-2xl border bg-card p-3 shadow-xs lg:hidden">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
          Pesanan / Bill Aktif
        </span>
        {activeBill && (
          <button
            type="button"
            onClick={() => onOpenBill(activeBill.id)}
            className="inline-flex min-h-12 cursor-pointer items-center px-1 text-xs font-bold text-primary-strong hover:underline"
          >
            Detail / Cetak
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          aria-label="Pilih transaksi atau bill aktif"
          value={activeBillId ?? ''}
          onChange={(e) => onSelectBill(e.target.value || null)}
          className="min-h-12 w-full min-w-0 cursor-pointer rounded-xl border border-border bg-surface/60 px-3 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:flex-1"
        >
          <option value="">
            Transaksi Baru{saleLineCount > 0 ? ` (${saleLineCount} item)` : ''}
          </option>
          {openBills.map((bill) => (
            <option key={bill.id} value={bill.id}>
              {bill.buyerName} (#{bill.number}) · {formatRupiah(billDisplayTotal(bill))}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={openBills.length >= maxBills}
          title={openBills.length >= maxBills ? `Maksimal ${maxBills} bill terbuka` : 'Buat bill terbuka baru'}
          onClick={onNewBill}
          className="inline-flex min-h-12 w-full shrink-0 cursor-pointer items-center justify-center gap-1 rounded-xl border border-dashed border-primary/50 bg-card px-3 text-xs font-bold text-primary-strong transition-colors hover:bg-primary-soft/50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          <Plus aria-hidden className="size-3.5" />
          <span>Bill ({openBills.length}/{maxBills})</span>
        </button>
      </div>
      {billsFull && (
          <p role="status" className="px-1 pt-1 text-xs font-semibold text-primary-strong">
            Bill terbuka sudah {maxBills}. Bayar atau batalkan salah satu dulu.
          </p>
        )}
    </div>
  );
}

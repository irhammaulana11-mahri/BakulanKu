import { formatRupiah } from '@bakulanku/shared';
import { Plus } from 'lucide-react';
import { billDisplayTotal, type PosBill } from '@/lib/pos/bill';

/** The bill picker at the top of the cart: which transaction is open, and a button for a new bill. */
export function PosCartBillHeader({ openBills, maxBills, billsFull, activeBillId, saleLineCount, onSelectBill, onNewBill }: {
  openBills: PosBill[];
  maxBills: number;
  billsFull: boolean;
  activeBillId: string | null;
  saleLineCount: number;
  onSelectBill: (billId: string | null) => void;
  onNewBill: () => void;
}) {
  return (
  <div className="space-y-2 border-b bg-surface/80 px-4 py-3">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
        Pesanan / Bill Aktif
      </span>
      <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
        {openBills.length > 0 ? `${openBills.length} bill terbuka` : 'Transaksi baru'}
      </span>
    </div>
    <div className="flex items-center gap-2">
      <select
        aria-label="Pilih transaksi atau bill aktif"
        value={activeBillId ?? ''}
        onChange={(e) => onSelectBill(e.target.value || null)}
        className="min-h-12 min-w-0 flex-1 cursor-pointer rounded-xl border border-border bg-card px-3 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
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
        className="inline-flex min-h-12 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-dashed border-primary/50 bg-card px-3 text-xs font-bold text-primary-strong transition-colors hover:bg-primary-soft/50 disabled:cursor-not-allowed disabled:opacity-50"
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

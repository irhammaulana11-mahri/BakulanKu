'use client';

import { formatRupiah } from '@bakulanku/shared';
import { ReceiptText } from 'lucide-react';
import { TextField } from '@/components/ui/text-field';
import { BILL_FULL_MESSAGE, billDisplayTotal, type PosBill } from '@/lib/pos/bill';
import { cn } from '@/lib/utils';

/** Where to put the cart: a new bill (with its name) or one of the open bills. */
export function PosBillTargetPicker({ effectiveTarget, isFull, maxBills, openBills, buyerName, nameError, onTarget, onBuyerName }: {
  /** `'new'` or the id of an open bill. */
  effectiveTarget: string;
  /** No room for another open bill. */
  isFull: boolean;
  maxBills: number;
  openBills: readonly PosBill[];
  buyerName: string;
  nameError: string | null;
  onTarget: (target: 'new' | string) => void;
  /** The parent keeps the name and re-checks it while an error is showing. */
  onBuyerName: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground">
        Tujuan penyimpanan
      </p>

      <label
        className={cn(
          'flex min-h-12 items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors',
          isFull ? 'cursor-not-allowed bg-muted/60 opacity-60' : 'cursor-pointer',
          effectiveTarget === 'new' ? 'border-primary bg-primary-soft/50' : 'border-border bg-card hover:bg-surface/60',
        )}
      >
        <div>
          <p className="text-sm font-bold text-foreground">Buat bill baru</p>
          <p className="text-xs text-muted-foreground">
            {isFull ? (maxBills === 5 ? BILL_FULL_MESSAGE : `Maksimal ${maxBills} bill terbuka.`) : 'Catat untuk meja atau pelanggan baru.'}
          </p>
        </div>
        <input
          type="radio"
          name="bill-target"
          value="new"
          disabled={isFull}
          checked={effectiveTarget === 'new'}
          onChange={() => onTarget('new')}
          className="size-4 accent-primary"
        />
      </label>

      {effectiveTarget === 'new' && !isFull && (
        <div className="rounded-xl border border-border bg-surface/50 p-3.5">
          <TextField
            label="Nama pemesan / meja"
            value={buyerName}
            maxLength={40}
            onChange={(e) => onBuyerName(e.target.value)}
            placeholder="Contoh: Meja 2 atau Pak Budi"
            hint="2–40 huruf"
            error={nameError ?? undefined}
            required
          />
        </div>
      )}

      {openBills.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-xs font-semibold text-muted-foreground">Atau gabung ke bill terbuka:</p>
          <ul className="space-y-2">
            {openBills.map((bill) => {
              const selected = effectiveTarget === bill.id;
              return (
                <li key={bill.id}>
                  <label
                    className={cn(
                      'flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition-colors',
                      selected ? 'border-primary bg-primary-soft/50' : 'border-border bg-card hover:bg-surface/60',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                        <ReceiptText aria-hidden className="size-3.5 shrink-0 text-primary-strong" />
                        <span className="truncate">{bill.buyerName}</span>
                        <span className="text-xs text-muted-foreground">#{bill.number}</span>
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Total sementara {formatRupiah(billDisplayTotal(bill))}
                      </p>
                    </div>
                    <input
                      type="radio"
                      name="bill-target"
                      value={bill.id}
                      checked={selected}
                      onChange={() => onTarget(bill.id)}
                      className="size-4 accent-primary"
                    />
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

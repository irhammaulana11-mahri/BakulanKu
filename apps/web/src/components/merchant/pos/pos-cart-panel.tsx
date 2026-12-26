'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Minus, Plus, ReceiptText, ShoppingBasket, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { activeBillItems, billDisplayTotal, type PosBill } from '@/lib/pos/bill';
import type { PricedLine } from '@/lib/pos/sale';
import { useSay } from '../merchant-store';

/** The cart on wide screens: the open bills, the lines of the current sale or bill, the total and the way to pay. The parent owns the sale. */
export function PosCartPanel({
  openBills, maxBills, billsFull, activeBillId, activeBill, saleLineCount, count, pricedLines, total, savingBillDraft,
  onSelectBill, onNewBill, onOpenBill, onClearSale, onStep, onRemoveLine, onSaveAdditions, onCancelAdditions, onPay, onSaveToBill,
}: {
  openBills: PosBill[];
  maxBills: number;
  billsFull: boolean;
  activeBillId: string | null;
  activeBill: PosBill | null;
  saleLineCount: number;
  count: number;
  pricedLines: PricedLine[];
  total: number;
  savingBillDraft: boolean;
  onSelectBill: (billId: string | null) => void;
  onNewBill: () => void;
  onOpenBill: (billId: string) => void;
  onClearSale: () => void;
  onStep: (line: PricedLine, direction: 'up' | 'down') => void;
  onRemoveLine: (line: PricedLine) => void;
  onSaveAdditions: () => void | Promise<void>;
  onCancelAdditions: () => void;
  onPay: () => void;
  onSaveToBill: () => void;
}) {
  const say = useSay();
  return (
    <aside aria-label="Keranjang kasir" className="hidden lg:sticky lg:top-6 lg:col-span-4 lg:block">
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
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

        <div className="flex items-center justify-between gap-2 border-b bg-surface/40 px-4 py-2 text-xs">
          {activeBill ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
                <ReceiptText className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
                <span>Bill terbuka · {activeBillItems(activeBill).length} item</span>
              </span>
              <button
                type="button"
                onClick={() => onOpenBill(activeBill.id)}
                className="inline-flex min-h-12 shrink-0 cursor-pointer items-center px-1 font-bold text-primary-strong hover:underline"
              >
                Detail / Cetak
              </button>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
                <ShoppingBasket className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
                <span>{count > 0 ? say(`${count} jenis barang`) : 'Penjualan langsung'}</span>
              </span>
              {count > 0 && (
                <button
                  type="button"
                  onClick={onClearSale}
                  className="inline-flex min-h-12 cursor-pointer items-center px-1 font-bold text-muted-foreground transition-colors hover:text-destructive"
                >
                  Kosongkan
                </button>
              )}
            </>
          )}
        </div>

        {activeBill ? (
          <>
            <div className="max-h-[52vh] divide-y overflow-y-auto">
              {activeBillItems(activeBill).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-foreground">{item.productName}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)} × {formatRupiah(item.unitPrice)}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-foreground">
                    {formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}
                  </span>
                </div>
              ))}
              {pricedLines.map((line) => (
                <div key={`draft:${line.line.productId}:${line.line.unitId}`} className="space-y-2 bg-primary-soft/25 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-foreground">{line.product.name}</p>
                        <Badge tone="warning">Baru</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {formatRupiah(line.unitPrice)} / {line.unit.name}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-extrabold tabular-nums text-foreground">
                      {formatRupiah(line.subtotal)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Kurangi ${line.product.name}`}
                        onClick={() => onStep(line, 'down')}
                        className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card hover:bg-surface"
                      >
                        <Minus className="size-4" aria-hidden="true" />
                      </button>
                      <span className="min-w-14 text-center text-xs font-bold tabular-nums">
                        {formatQuantity(line.line.quantity, line.unit.name)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tambah ${line.product.name}`}
                        onClick={() => onStep(line, 'up')}
                        className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card hover:bg-surface"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label={`Hapus ${line.product.name}`}
                      onClick={() => onRemoveLine(line)}
                      className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-destructive hover:bg-surface"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-3 border-t bg-surface/60 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-muted-foreground">Total bill</span>
                <span className="text-xl font-extrabold tabular-nums text-foreground">
                  {formatRupiah(billDisplayTotal(activeBill) + total)}
                </span>
              </div>
              {count > 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  <Button
                    type="button"
                    size="lg"
                    loading={savingBillDraft}
                    disabled={savingBillDraft}
                    onClick={() => void onSaveAdditions()}
                    className="w-full"
                  >
                    Simpan tambahan ({count})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    disabled={savingBillDraft}
                    onClick={onCancelAdditions}
                    className="w-full border border-border bg-card text-foreground hover:bg-surface"
                  >
                    Batal
                  </Button>
                </div>
              ) : (
                <Button size="lg" className="w-full" onClick={() => onOpenBill(activeBill.id)}>
                  Bayar &amp; tutup bill
                </Button>
              )}
            </div>
          </>
        ) : count === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <ShoppingBasket className="size-8 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-sm font-bold text-foreground">Keranjang masih kosong</p>
            <p className="text-xs text-muted-foreground">{say('Ketuk barang di sebelah kiri untuk mulai mencatat penjualan.')}</p>
          </div>
        ) : (
          <>
            <ul className="max-h-[52vh] divide-y overflow-y-auto">
              {pricedLines.map((line) => (
                <li key={`${line.line.productId}:${line.line.unitId}`} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">{line.product.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatRupiah(line.unitPrice)} / {line.unit.name}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-extrabold tabular-nums text-foreground">
                      {formatRupiah(line.subtotal)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Kurangi ${line.product.name}`}
                        onClick={() => onStep(line, 'down')}
                        className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card hover:bg-surface"
                      >
                        <Minus className="size-4" aria-hidden="true" />
                      </button>
                      <span className="min-w-16 text-center text-sm font-bold tabular-nums">
                        {formatQuantity(line.line.quantity, line.unit.name)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tambah ${line.product.name}`}
                        onClick={() => onStep(line, 'up')}
                        className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card hover:bg-surface"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label={`Hapus ${line.product.name}`}
                      onClick={() => onRemoveLine(line)}
                      className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-destructive hover:bg-surface"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="space-y-3 border-t bg-surface/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-muted-foreground">Total</span>
                <span className="text-2xl font-extrabold tracking-tight tabular-nums text-foreground">{formatRupiah(total)}</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <Button size="lg" className="w-full" onClick={onPay}>
                  Bayar · {formatRupiah(total)}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={onSaveToBill}
                  className="w-full gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
                >
                  <ReceiptText aria-hidden className="size-4 text-primary-strong" />
                  Simpan ke bill
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

'use client';

import { formatQuantity, formatRupiah, type Quantity } from '@bakulanku/shared';
import { Check, Minus, Plus, Store, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { CartSummary, HydratedCartLine } from '@/lib/buyer/cart';
import { formatUnitContent, type PublicStore } from '@/lib/buyer/catalog';
import { stepQuantity } from '@/lib/quantity-step';
import type { wordsFor } from '@/lib/terms';
import { cn } from '@/lib/utils';

const stepButtonClass =
  'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-strong transition-colors hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring';

/** The first step: the lines in the cart, with amount, substitute choice and a remove button. */
export function CartSheetCartStep({ store, lines, summary, addTo, say, onSetQuantity, onRemove, onToggleSubstitute }: {
  store: PublicStore;
  lines: readonly HydratedCartLine[];
  summary: CartSummary;
  /** Set when the cart goes to an order the buyer already placed. */
  addTo?: { orderId: string; token: string; code: string } | null;
  say: ReturnType<typeof wordsFor>;
  onSetQuantity: (productId: string, unitId: string, quantity: Quantity) => void;
  onRemove: (productId: string, unitId: string) => void;
  onToggleSubstitute: (productId: string, unitId: string, allow: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {addTo && (
        <div className="rounded-xl border border-primary/25 bg-primary-soft/60 p-3.5 text-xs leading-relaxed text-foreground">
          <p className="font-extrabold text-primary-strong">Tambahan untuk pesanan {addTo.code}</p>
          <p className="mt-0.5 text-muted-foreground">
            {say('Barang di keranjang ini dikirim sebagai pesanan tambahan dengan nomor dan data pemesan yang sama.')}
          </p>
        </div>
      )}
      {lines.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {say('Keranjang masih kosong. Pilih barang dari daftar toko dulu.')}
        </p>
      ) : (
        <>
          {summary.unavailableCount > 0 && (
            <div role="alert" className="rounded-xl bg-primary-soft p-3 text-xs font-semibold text-primary-strong">
              {say(`Ada ${summary.unavailableCount} barang yang sedang habis atau tidak lagi dijual. Hapus dulu supaya bisa lanjut pesan.`)}
            </div>
          )}

          <ul className="divide-y rounded-2xl border bg-card">
            {lines.map((line) => {
              const stepSize: Quantity = line.weighed ? '0.25' : '1';
              const contentText = formatUnitContent(line.unitContent, line.baseUnitName);
              return (
                <li key={`${line.productId}:${line.unitId}`} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold leading-snug text-foreground">{line.productName}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {line.unitName}
                        {contentText ? ` · ${contentText}` : ''}
                        {line.appliedUnitPrice !== null && ` · ${formatRupiah(line.appliedUnitPrice)}`}
                      </p>
                      {line.wholesaleApplied && (
                        <Badge tone="success" className="mt-1.5">Harga grosir</Badge>
                      )}
                      {!line.available && (
                        <Badge tone="warning" className="mt-1.5">
                          {line.unavailableReason === 'habis' ? 'Sedang habis' : 'Tidak lagi dijual'}
                        </Badge>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onRemove(line.productId, line.unitId);
                      }}
                      aria-label={`Hapus ${line.productName}`}
                      className="-mt-1 -mr-1 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-surface hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </div>

                  {line.available && (
                    <>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-xl border border-border bg-surface/60 p-0.5">
                          <button
                            type="button"
                            className={stepButtonClass}
                            aria-label={`Kurangi ${line.productName}`}
                            onClick={() => {
                              onSetQuantity(
                                line.productId,
                                line.unitId,
                                stepQuantity(line.quantity, 'down', { step: stepSize, min: '0', max: '9999' }),
                              );
                            }}
                          >
                            <Minus aria-hidden className="size-4" />
                          </button>
                          <span className="min-w-14 px-2 text-center text-sm font-extrabold tabular-nums">
                            {formatQuantity(line.quantity, line.unitName)}
                          </span>
                          <button
                            type="button"
                            className={stepButtonClass}
                            aria-label={`Tambah ${line.productName}`}
                            onClick={() => {
                              onSetQuantity(
                                line.productId,
                                line.unitId,
                                stepQuantity(line.quantity, 'up', { step: stepSize, min: '0', max: '9999' }),
                              );
                            }}
                          >
                            <Plus aria-hidden className="size-4" />
                          </button>
                        </div>
                        <span className="text-sm font-extrabold tabular-nums text-foreground">
                          {formatRupiah(line.subtotal)}
                        </span>
                      </div>

                      <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 border-t pt-2.5 text-xs">
                        <span className="text-muted-foreground">
                          <strong className="block font-semibold text-foreground">Boleh diganti merek lain</strong>
                          Jika habis, pedagang boleh tawarkan pengganti.
                        </span>
                        <span className="relative inline-flex size-12 shrink-0 items-center justify-center">
                          <input
                            type="checkbox"
                            checked={line.allowSubstitute}
                            onChange={(event) => {
                              onToggleSubstitute(line.productId, line.unitId, event.target.checked);
                            }}
                            className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                          />
                          <span
                            aria-hidden
                            className={cn(
                              'inline-flex size-5 items-center justify-center rounded border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
                              line.allowSubstitute
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-muted-foreground bg-card',
                            )}
                          >
                            {line.allowSubstitute && <Check className="size-3.5" />}
                          </span>
                        </span>
                      </label>
                    </>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="flex items-start gap-3 rounded-xl bg-surface/70 p-3.5 text-xs leading-relaxed text-muted-foreground">
            <Store aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
            <div>
              <p className="font-bold text-foreground">
                {addTo
                  ? 'Dikirim langsung sebagai pesanan tambahan'
                  : store.acceptsPrepay
                    ? 'Ambil di lapak, bayar saat ambil atau di muka'
                    : 'Ambil di lapak, bayar saat ambil'}
              </p>
              <p className="mt-0.5">
                {addTo
                  ? 'Tidak perlu mengisi nama atau nomor WhatsApp lagi. Pesanan tambahan mendapat kode sendiri.'
                  : summary.hasWeighedItems
                    ? 'Harga akhir menyesuaikan berat timbangan dan konfirmasi pedagang. Cara bayar dipilih di langkah berikutnya.'
                    : 'Harga tetap, menunggu konfirmasi stok dari pedagang. Cara bayar dipilih di langkah berikutnya.'}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

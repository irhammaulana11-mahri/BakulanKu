'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { ShoppingBag } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cartLineKey, type summarizeCart, type HydratedCartLine } from '@/lib/buyer/cart';
import type { wordsFor } from '@/lib/terms';

/** The cart beside the list on a wide screen: the lines, the estimated total, and the way to order. */
export function StoreFrontCartAside({ lines, summary, say, onOpenCart }: {
  lines: readonly HydratedCartLine[];
  summary: ReturnType<typeof summarizeCart>;
  say: ReturnType<typeof wordsFor>;
  onOpenCart: () => void;
}) {
  return (
    <aside aria-label="Ringkasan keranjang" className="hidden lg:sticky lg:top-6 lg:col-span-4 lg:block">
      <div className="rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex items-center justify-between gap-2 border-b pb-3">
          <h2 className="text-base font-extrabold">Keranjang Belanja</h2>
          <Badge tone={summary.lineCount > 0 ? 'success' : 'neutral'}>
            {say(`${summary.lineCount} barang`)}
          </Badge>
        </div>

        {lines.length === 0 ? (
          <div className="py-6 text-center">
            <ShoppingBag aria-hidden className="mx-auto size-8 text-muted-foreground/60" />
            <p className="mt-2 text-sm font-semibold text-foreground">Keranjang masih kosong</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {say('Pilih barang di sebelah kiri untuk mulai memesan.')}
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-4">
            <ul className="divide-y">
              {lines.map((line) => (
                <li key={cartLineKey(line.productId, line.unitId)} className="flex items-start justify-between gap-3 py-2.5 first:pt-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">{line.productName}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatQuantity(line.quantity, line.unitName)}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold tabular-nums">
                    {formatRupiah(line.subtotal)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between border-t pt-3">
              <span className="text-sm font-semibold text-muted-foreground">Perkiraan total</span>
              <span className="text-lg font-extrabold tabular-nums text-primary-strong">
                {formatRupiah(summary.estimatedTotal)}
              </span>
            </div>

            <Button type="button" size="lg" className="w-full" onClick={onOpenCart}>
              Lanjut ke Pemesanan
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}

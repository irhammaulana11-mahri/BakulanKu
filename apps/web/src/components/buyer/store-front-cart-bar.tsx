'use client';

import { formatRupiah } from '@bakulanku/shared';
import { ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { summarizeCart } from '@/lib/buyer/cart';
import type { wordsFor } from '@/lib/terms';

/** The bar at the bottom of a phone or tablet screen: how many items, the total, and a tap to open the cart. */
export function StoreFrontCartBar({ summary, say, onOpen }: {
  summary: ReturnType<typeof summarizeCart>;
  say: ReturnType<typeof wordsFor>;
  onOpen: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur lg:hidden">
      <div className="mx-auto max-w-2xl">
        <Button
          type="button"
          className="min-h-12 w-full justify-between gap-3 rounded-xl px-4 text-sm font-bold shadow-xs"
          onClick={onOpen}
        >
          <span className="flex min-w-0 items-center gap-2 whitespace-nowrap">
            <ShoppingBag aria-hidden className="size-4 shrink-0" />
            <span>{say(`Keranjang · ${summary.lineCount} barang`)}</span>
          </span>
          <span className="shrink-0 font-extrabold tabular-nums">{formatRupiah(summary.estimatedTotal)}</span>
        </Button>
      </div>
    </div>
  );
}

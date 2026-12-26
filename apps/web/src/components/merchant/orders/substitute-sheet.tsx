'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Search, X } from 'lucide-react';
import { useState } from 'react';
import { Sheet } from '@/components/ui/sheet';
import type { OrderLine } from '@/lib/orders/board';
import { substituteOptions, type SubstituteOption } from '@/lib/orders/confirm';
import type { Product } from '@/lib/products/list';

export function SubstituteSheet({ line, products, onPick, onClose }: {
  /** The line being replaced; null keeps the sheet closed. */
  line: OrderLine | null;
  products: Product[];
  onPick: (option: SubstituteOption) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const options = line ? substituteOptions(products, line, q) : [];
  return (
    <Sheet
      open={line !== null}
      onOpenChange={(open) => {
        if (open) return;
        setQ('');
        onClose();
      }}
      title="Pilih pengganti"
      description={line ? `Untuk ${line.productName}. Pembeli harus setuju dulu.` : undefined}
    >
      <div className="flex flex-col gap-3">
        <div className="relative">
          <label htmlFor="substitute-search" className="sr-only">Cari barang pengganti</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="substitute-search"
            type="search"
            autoComplete="off"
            title="Cari nama barang pengganti"
            placeholder="Cari barang pengganti…"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ('')}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        {options.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Tidak ada barang yang cocok.</p>}
        <ul className="flex flex-col gap-2">
          {options.map((option) => (
            <li key={option.unitId}>
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  onPick(option);
                }}
                className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="min-w-0 font-bold text-foreground break-words">{option.name}</span>
                <span className="shrink-0 text-sm font-bold tabular-nums text-primary-strong">{formatRupiah(option.price)} / {option.unit}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}

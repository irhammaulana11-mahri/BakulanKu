'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useState } from 'react';
import { Sheet } from '@/components/ui/sheet';
import { TextField } from '@/components/ui/text-field';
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
        <TextField label="Cari barang" type="search" value={q} onChange={(event) => setQ(event.target.value)} />
        {options.length === 0 && <p className="text-muted-foreground">Tidak ada barang yang cocok.</p>}
        <ul className="flex flex-col gap-2">
          {options.map((option) => (
            <li key={option.unitId}>
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  onPick(option);
                }}
                className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border bg-card px-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="min-w-0 font-bold break-words">{option.name}</span>
                <span className="shrink-0 text-sm text-muted-foreground">{formatRupiah(option.price)} / {option.unit}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}

'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { ChevronDown, Minus, Plus, Trash2 } from 'lucide-react';
import { useSay } from '@/components/merchant/merchant-store';
import { isWeighed, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import { stepQuantity } from '@/lib/quantity-step';

const stepOf = (line: PricedLine) => (isWeighed(line.product, line.unit) ? '0.1' : '1');
const stepButton = 'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-card focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';

/** The items in the sale, folded away, with buttons to change an amount or take an item out. */
export function PosCheckoutLines({ lines, onChange }: { lines: readonly PricedLine[]; onChange: (lines: SaleLine[]) => void }) {
  const say = useSay();

  const setQuantity = (target: PricedLine, direction: 'up' | 'down') => {
    const next = stepQuantity(target.line.quantity, direction, { step: stepOf(target), min: '0', max: '999999' });
    onChange(lines.map((l) => (l === target ? { ...l.line, quantity: next } : l.line)).filter((l) => /[1-9]/.test(l.quantity)));
  };

  return (
    <details className="group rounded-xl border border-border bg-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm font-bold text-foreground [&::-webkit-details-marker]:hidden">
        <span>{say(`Rincian ${lines.length} jenis barang`)}</span>
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="divide-y border-t">
        {lines.map((priced) => (
          <li key={`${priced.line.productId}:${priced.line.unitId}`} className="flex flex-col gap-2.5 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold break-words text-foreground">{priced.product.name}</p>
                <p className="text-xs text-muted-foreground">
                  {formatRupiah(priced.unitPrice)} / {priced.unit.name}{priced.wholesale ? ' · harga grosir' : ''}
                </p>
              </div>
              <p className="shrink-0 font-extrabold tabular-nums text-foreground">{formatRupiah(priced.subtotal)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className={stepButton} aria-label={`Kurangi ${priced.product.name}`} onClick={() => setQuantity(priced, 'down')}>
                <Minus aria-hidden className="size-4" />
              </button>
              <p className="min-w-0 flex-1 text-center text-base font-bold tabular-nums">{formatQuantity(priced.line.quantity, priced.unit.name)}</p>
              <button type="button" className={stepButton} aria-label={`Tambah ${priced.product.name}`} onClick={() => setQuantity(priced, 'up')}>
                <Plus aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                className={stepButton}
                aria-label={`Hapus ${priced.product.name}`}
                onClick={() => onChange(lines.filter((l) => l !== priced).map((l) => l.line))}
              >
                <Trash2 aria-hidden className="size-4 text-destructive" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

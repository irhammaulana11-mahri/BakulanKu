'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatUnitContent } from '@/lib/buyer/catalog';
import { unitPrice, type PricedLine } from '@/lib/pos/sale';
import type { Product } from '@/lib/products/list';
import { cn } from '@/lib/utils';

type Unit = Product['units'][number];

/** One product in the bill catalog: its price, add or amount buttons, and the unit choice. */
export function PosBillCatalogRow({ product, units, activeUnit, inLine, onAdd, onStep, onPickUnit }: {
  product: Product;
  /** Units the cashier may sell. */
  units: readonly Unit[];
  activeUnit: Unit;
  /** The line already in the bill for this product and unit, if any. */
  inLine: PricedLine | undefined;
  onAdd: () => void;
  onStep: (line: PricedLine, direction: 'up' | 'down') => void;
  onPickUnit: (unitId: string) => void;
}) {
  const baseUnitName = product.units.find((u) => u.isBase)?.name ?? activeUnit.name;
  const price = unitPrice(product, activeUnit);

  return (
    <li className="flex flex-col gap-2.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-foreground">{product.name}</p>
          <p className="text-xs font-bold tabular-nums text-primary-strong">
            {price !== null ? `${formatRupiah(price)} / ${activeUnit.name}` : '-'}
          </p>
        </div>

        {inLine ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label={`Kurangi ${product.name}`}
              onClick={() => onStep(inLine, 'down')}
              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-xl border border-border bg-surface hover:bg-card"
            >
              <Minus aria-hidden className="size-4" />
            </button>
            <span className="min-w-14 text-center text-xs font-extrabold tabular-nums">
              {formatQuantity(inLine.line.quantity, activeUnit.name)}
            </span>
            <button
              type="button"
              aria-label={`Tambah ${product.name}`}
              onClick={() => onStep(inLine, 'up')}
              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-xl border border-primary/30 bg-primary-soft text-primary-strong hover:bg-primary hover:text-primary-foreground"
            >
              <Plus aria-hidden className="size-4" />
            </button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={onAdd}
            className="min-h-12 shrink-0 gap-1.5 rounded-xl border border-primary/30 bg-primary-soft/60 px-3.5 text-xs font-bold text-primary-strong hover:bg-primary hover:text-primary-foreground"
          >
            <Plus aria-hidden className="size-3.5" />
            Tambah
          </Button>
        )}
      </div>

      {units.length > 1 && (
        <div role="group" aria-label={`Pilih satuan ${product.name}`} className="flex flex-wrap gap-1.5">
          {units.map((u) => {
            const selected = activeUnit.id === u.id;
            const content = formatUnitContent(u.content, baseUnitName);
            return (
              <button
                key={u.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onPickUnit(u.id)}
                className={cn(
                  'inline-flex min-h-12 cursor-pointer items-center gap-1 rounded-xl border px-3 text-xs font-bold transition-colors',
                  selected
                    ? 'border-primary bg-primary-soft text-primary-strong'
                    : 'border-border bg-surface/60 text-muted-foreground hover:text-foreground',
                )}
              >
                <span>{u.name}</span>
                {content && <span className="text-[11px] font-normal">({content})</span>}
              </button>
            );
          })}
        </div>
      )}
    </li>
  );
}

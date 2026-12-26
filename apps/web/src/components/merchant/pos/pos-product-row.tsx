'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Minus, Plus } from 'lucide-react';
import { ProductPhoto } from '@/components/product-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getProductInitials } from '@/lib/products/initials';
import { sellableUnits, unitPrice, unsellableReason, type PricedLine } from '@/lib/pos/sale';
import type { Product } from '@/lib/products/list';
import { photoUrl } from '@/lib/products/photo';
import { cn } from '@/lib/utils';
import { priceLabel } from './pos-product-card';

type Unit = Product['units'][number];

/** One product as a row of the Kasir list view. The parent owns the sale and the chosen unit. */
export function PosProductRow({
  product, activeUnit, pricedLines, storeId, onTap, onSelectUnit, onStep,
}: {
  product: Product;
  activeUnit: Unit | undefined;
  pricedLines: PricedLine[];
  storeId: string;
  onTap: () => void;
  onSelectUnit: (unitId: string) => void;
  onStep: (line: PricedLine, direction: 'up' | 'down') => void;
}) {
  const reason = unsellableReason(product);
  const units = sellableUnits(product);
  const activePrice = activeUnit ? unitPrice(product, activeUnit) : null;
  const inCartLines = pricedLines.filter((l) => l.line.productId === product.id);
  const inlineLine = activeUnit ? inCartLines.find((l) => l.line.unitId === activeUnit.id) : undefined;
  return (
    <li key={product.id} className={cn('flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between', reason !== null && 'bg-muted/50')}>
      <button
        type="button"
        disabled={reason !== null}
        onClick={onTap}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-muted-foreground"
      >
        {product.photoId ? (
          <ProductPhoto url={photoUrl(storeId, product.id, product.photoId)} name={product.name} className="size-11 rounded-xl" />
        ) : (
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-surface text-xs font-extrabold text-primary-strong">
            {getProductInitials(product.name)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground">{product.name}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold tabular-nums text-primary-strong">
              {activeUnit && activePrice !== null ? `${formatRupiah(activePrice)} / ${activeUnit.name}` : priceLabel(product)}
            </span>
            {reason && <Badge tone="warning">{reason}</Badge>}
            {!inlineLine && inCartLines.length > 0 && (
              <Badge tone="success">{inCartLines.length} di keranjang</Badge>
            )}
          </div>
        </div>
      </button>

      {units.length > 1 && (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={`Pilih satuan ${product.name}`}>
          {units.map((u) => {
            const selected = activeUnit?.id === u.id;
            return (
              <button
                key={u.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectUnit(u.id)}
                className={cn(
                  'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-lg border px-3 text-xs font-bold transition-colors',
                  selected
                    ? 'border-primary bg-primary-soft text-primary-strong'
                    : 'border-border bg-surface/60 text-muted-foreground hover:text-foreground',
                )}
              >
                {u.name}
              </button>
            );
          })}
        </div>
      )}

      {inlineLine ? (
        <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
          <button
            type="button"
            aria-label={`Kurangi ${product.name}`}
            onClick={() => onStep(inlineLine, 'down')}
            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface/60 hover:bg-surface"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span className="min-w-8 text-center text-sm font-extrabold tabular-nums">{inlineLine.line.quantity}</span>
          <button
            type="button"
            aria-label={`Tambah ${product.name}`}
            onClick={() => onStep(inlineLine, 'up')}
            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-primary-soft/60 text-primary-strong hover:bg-primary-soft"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={reason !== null}
          onClick={onTap}
          className="shrink-0 gap-1 self-end border border-border bg-card text-xs text-foreground hover:bg-surface sm:self-auto"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          Tambah
        </Button>
      )}
    </li>
  );
}

'use client';

import { formatQuantity, formatRupiah, parseQuantity } from '@bakulanku/shared';
import { Minus, Plus } from 'lucide-react';
import { ProductPhoto } from '@/components/product-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatUnitContent, WEIGHED_QUICK_AMOUNTS } from '@/lib/buyer/catalog';
import { isWeighed, sellableUnits, unitPrice, unsellableReason, type PricedLine } from '@/lib/pos/sale';
import { getProductInitials } from '@/lib/products/initials';
import type { Product } from '@/lib/products/list';
import { photoUrl } from '@/lib/products/photo';
import { cn } from '@/lib/utils';

type Unit = Product['units'][number];

export function priceLabel(product: Product) {
  const units = sellableUnits(product);
  const base = units.find((u) => u.isBase) ?? units[0];
  if (!base) return 'Belum ada harga';
  return `${formatRupiah(unitPrice(product, base)!)} / ${base.name}`;
}

/** One product as a card of the Kasir grid view. The parent owns the sale and the chosen unit. */
export function PosProductCard({
  product, activeUnit, pricedLines, storeId, onTap, onAdd, onSetAmount, onSelectUnit, onStep,
}: {
  product: Product;
  activeUnit: Unit | undefined;
  pricedLines: PricedLine[];
  storeId: string;
  onTap: () => void;
  onAdd: (unitId: string, quantity: string) => void;
  /** Replaces the quantity of this unit in the sale with a quick weighed amount. */
  onSetAmount: (unit: Unit, quantity: string) => void;
  onSelectUnit: (unitId: string) => void;
  onStep: (line: PricedLine, direction: 'up' | 'down') => void;
}) {
  const reason = unsellableReason(product);
  const units = sellableUnits(product);
  const baseUnitName = product.units.find((u) => u.isBase)?.name ?? activeUnit?.name ?? '';
  const activePrice = activeUnit ? unitPrice(product, activeUnit) : null;
  const weighed = activeUnit ? isWeighed(product, activeUnit) : false;
  const inCartLines = pricedLines.filter((l) => l.line.productId === product.id);
  const inlineLine = activeUnit ? inCartLines.find((l) => l.line.unitId === activeUnit.id) : undefined;
  const badgeText = inlineLine
    ? `${inlineLine.line.quantity}×`
    : inCartLines.length > 0
      ? `${inCartLines.length} di keranjang`
      : null;

  return (
    <li
      key={product.id}
      className={cn(
        'flex h-full flex-col justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card transition-colors',
        inCartLines.length > 0 && 'border-primary/50 ring-1 ring-primary/15',
        reason !== null && 'bg-muted/60',
      )}
    >
      <div className="space-y-3">
        <button
          type="button"
          disabled={reason !== null}
          onClick={onTap}
          className="flex w-full cursor-pointer items-start justify-between gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-muted-foreground"
        >
          <div className="flex min-w-0 items-start gap-3">
            {product.photoId ? (
              <ProductPhoto
                url={photoUrl(storeId, product.id, product.photoId)}
                name={product.name}
                className="size-12 shrink-0 rounded-xl"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-surface text-xs font-extrabold text-primary-strong"
              >
                {getProductInitials(product.name)}
              </span>
            )}
            <div className="min-w-0 space-y-1">
              <p className="line-clamp-2 text-sm font-bold leading-snug text-foreground">{product.name}</p>
              <p className="text-base font-extrabold tabular-nums text-primary-strong">
                {activeUnit && activePrice !== null ? (
                  <>
                    {formatRupiah(activePrice)}{' '}
                    <span className="text-xs font-semibold text-muted-foreground">/ {activeUnit.name}</span>
                  </>
                ) : (
                  priceLabel(product)
                )}
              </p>
            </div>
          </div>
          <div className="shrink-0">
            {reason ? (
              <Badge tone="warning">{reason}</Badge>
            ) : badgeText ? (
              <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums text-primary-foreground">
                {badgeText}
              </span>
            ) : null}
          </div>
        </button>

        {activeUnit?.wholesale && (
          <p className="rounded-lg bg-surface/70 px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
            Grosir {formatRupiah(activeUnit.wholesale.price)} / {activeUnit.name} mulai{' '}
            {formatQuantity(activeUnit.wholesale.minQuantity, activeUnit.name)}
          </p>
        )}

        {units.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Pilih satuan ${product.name}`}>
            {units.map((u) => {
              const selected = activeUnit?.id === u.id;
              const content = formatUnitContent(u.content, baseUnitName);
              return (
                <button
                  key={u.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectUnit(u.id)}
                  className={cn(
                    'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors',
                    selected
                      ? 'border-primary bg-primary-soft/80 text-primary-strong'
                      : 'border-border bg-surface/60 text-foreground hover:bg-surface',
                  )}
                >
                  <span>{u.name}</span>
                  {content && <span className="text-[11px] font-medium text-muted-foreground">({content})</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {reason === null && activeUnit && (
        inlineLine ? (
          <div className="space-y-2 border-t pt-2.5">
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                aria-label={`Kurangi ${product.name}`}
                onClick={() => onStep(inlineLine, 'down')}
                className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface/60 hover:bg-surface"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <span className="text-center text-sm font-extrabold tabular-nums text-foreground">
                {formatQuantity(inlineLine.line.quantity, activeUnit.name)}
              </span>
              <button
                type="button"
                aria-label={`Tambah ${product.name}`}
                onClick={() => onStep(inlineLine, 'up')}
                className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-primary-soft/60 text-primary-strong hover:bg-primary-soft"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
            {weighed && (
              <div className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-xl border border-border bg-surface/50">
                {WEIGHED_QUICK_AMOUNTS.map((preset) => {
                  const isCurrent = parseQuantity(inlineLine.line.quantity) === parseQuantity(preset.value);
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      aria-pressed={isCurrent}
                      onClick={() => onSetAmount(activeUnit, preset.value)}
                      className={cn(
                        'min-h-12 cursor-pointer px-1.5 text-xs font-bold transition-colors',
                        isCurrent
                          ? 'bg-primary-soft text-primary-strong'
                          : 'text-foreground hover:bg-surface',
                      )}
                    >
                      {preset.label} {activeUnit.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : weighed ? (
          <div className="border-t pt-2.5">
            <div className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-xl border border-border bg-surface/50">
              {WEIGHED_QUICK_AMOUNTS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onAdd(activeUnit.id, preset.value)}
                  className="min-h-12 cursor-pointer px-1.5 text-xs font-bold text-foreground transition-colors hover:bg-primary-soft/60 hover:text-primary-strong"
                >
                  + {preset.label} {activeUnit.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            onClick={() => onAdd(activeUnit.id, '1')}
            className="w-full gap-1.5 border border-primary/25 bg-primary-soft/60 text-sm font-bold text-primary-strong hover:bg-primary hover:text-primary-foreground"
          >
            <Plus aria-hidden className="size-4" />
            Tambah ke keranjang
          </Button>
        )
      )}
    </li>
  );
}

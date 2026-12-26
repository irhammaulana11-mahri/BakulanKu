'use client';

import {
  formatDurationHours,
  formatQuantity,
  formatRupiah,
  isWeighedLine,
  parseQuantity,
  priceLine,
  type Quantity,
} from '@bakulanku/shared';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { ProductPhoto } from '@/components/product-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cartLineKey, type CartItem, type PublicProduct } from '@/lib/buyer/cart';
import { formatUnitContent, WEIGHED_QUICK_AMOUNTS } from '@/lib/buyer/catalog';
import { publicPhotoUrl } from '@/lib/products/photo';
import { stepQuantity } from '@/lib/quantity-step';
import { cn } from '@/lib/utils';

interface ProductCardProps {
  product: PublicProduct;
  cartByLine: ReadonlyMap<string, CartItem>;
  acceptingOrders: boolean;
  /** The store's link name: the photo's address in the public catalogue. */
  slug: string;
  onSetQuantity: (product: PublicProduct, unitId: string, quantity: Quantity) => void;
}

const stepButtonClass =
  'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-strong transition-colors hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40';

export function ProductCard({ product, cartByLine, acceptingOrders, slug, onSetQuantity }: ProductCardProps) {
  const defaultUnit = product.units.find((u) => u.available) ?? product.units[0]!;
  const [selectedUnitId, setSelectedUnitId] = useState(defaultUnit.id);
  const selectedUnit = product.units.find((u) => u.id === selectedUnitId) ?? defaultUnit;
  const baseUnitName = product.units.find((u) => u.isBase)?.name ?? selectedUnit.name;

  const anyAvailable = product.units.some((u) => u.available);
  const weighed = isWeighedLine(product.kind, selectedUnit.isBase);
  const step: Quantity = weighed ? '0.25' : '1';
  const unitContent = formatUnitContent(selectedUnit.content, baseUnitName);

  const inCart = cartByLine.get(cartLineKey(product.id, selectedUnit.id));
  const currentQty = inCart?.quantity ?? null;

  const priced = currentQty
    ? priceLine(currentQty, { price: selectedUnit.price, wholesale: selectedUnit.wholesale ?? undefined }, { weighed })
    : null;
  const wholesaleActive = priced !== null && priced.unitPrice < selectedUnit.price;

  function stepBy(direction: 'up' | 'down') {
    const base = currentQty ?? '0';
    const next = stepQuantity(base, direction, { step, min: '0', max: '9999' });
    onSetQuantity(product, selectedUnit.id, next);
  }

  return (
    <article
      className={cn(
        'flex h-full flex-col justify-between gap-4 rounded-2xl border bg-card p-4 shadow-card transition-colors sm:p-5',
        !anyAvailable ? 'bg-surface/70' : currentQty ? 'border-primary/50 ring-1 ring-primary/15' : 'border-border',
      )}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <ProductPhoto url={product.photoId ? publicPhotoUrl(slug, product.id, product.photoId) : null} name={product.name} className="size-20" />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-extrabold leading-snug text-foreground break-words">{product.name}</h3>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="text-lg font-extrabold tabular-nums text-primary-strong">
                {formatRupiah(priced?.unitPrice ?? selectedUnit.price)}
              </span>
              <span className="text-xs font-semibold text-muted-foreground">
                / {selectedUnit.name}
                {unitContent ? ` (${unitContent})` : ''}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            {product.serviceDurationHours !== null && (
              <Badge tone="outline">Estimasi {formatDurationHours(product.serviceDurationHours)}</Badge>
            )}
            {!anyAvailable ? (
              <Badge tone="warning">Habis</Badge>
            ) : wholesaleActive ? (
              <Badge tone="success">Harga grosir</Badge>
            ) : product.priceDate ? (
              <Badge tone="neutral">Harga harian</Badge>
            ) : (
              <Badge tone="neutral">Harga tetap</Badge>
            )}
          </div>
        </div>

        {selectedUnit.wholesale && (
          <p className="rounded-lg bg-surface/70 px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
            Grosir {formatRupiah(selectedUnit.wholesale.price)} / {selectedUnit.name} mulai{' '}
            {formatQuantity(selectedUnit.wholesale.minQuantity, selectedUnit.name)}
          </p>
        )}

        {product.units.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Pilih satuan ${product.name}`}>
            {product.units.map((unit) => {
              const active = unit.id === selectedUnit.id;
              const content = formatUnitContent(unit.content, baseUnitName);
              const unitInCart = cartByLine.get(cartLineKey(product.id, unit.id));
              return (
                <button
                  key={unit.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedUnitId(unit.id)}
                  className={cn(
                    'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    active
                      ? 'border-primary bg-primary-soft/80 text-primary-strong'
                      : unit.available
                        ? 'border-border bg-surface/60 text-foreground hover:bg-surface'
                        : 'border-dashed border-border bg-surface/40 text-muted-foreground hover:bg-surface',
                  )}
                >
                  <span>{unit.name}</span>
                  {content && <span className="text-[11px] font-medium text-muted-foreground">({content})</span>}
                  {unitInCart && (
                    <span className="sr-only">
                      , sudah di keranjang {formatQuantity(unitInCart.quantity, unit.name)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div>
        {!anyAvailable ? null : !selectedUnit.available ? (
          <p className="rounded-xl bg-primary-soft px-3 py-2 text-xs font-semibold text-primary-strong">
            Satuan ini sedang habis. Pilih satuan lain jika tersedia.
          </p>
        ) : !acceptingOrders ? null : currentQty ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-xl border border-border bg-surface/60 p-0.5">
                <button
                  type="button"
                  className={stepButtonClass}
                  aria-label={`Kurangi ${formatQuantity(step, selectedUnit.name)}`}
                  onClick={() => stepBy('down')}
                >
                  <Minus aria-hidden className="size-4" />
                </button>
                <span className="min-w-16 px-2 text-center text-sm font-extrabold tabular-nums">
                  {formatQuantity(currentQty, selectedUnit.name)}
                </span>
                <button
                  type="button"
                  className={stepButtonClass}
                  aria-label={`Tambah ${formatQuantity(step, selectedUnit.name)}`}
                  onClick={() => stepBy('up')}
                >
                  <Plus aria-hidden className="size-4" />
                </button>
              </div>
              {priced && (
                <span className="text-right text-sm font-extrabold tabular-nums text-foreground">
                  {formatRupiah(priced.total)}
                </span>
              )}
            </div>

            {weighed && (
              <div className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-xl border border-border bg-surface/50">
                {WEIGHED_QUICK_AMOUNTS.map((preset) => {
                  const isCurrent = parseQuantity(currentQty) === parseQuantity(preset.value);
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      aria-pressed={isCurrent}
                      onClick={() => onSetQuantity(product, selectedUnit.id, preset.value)}
                      className={cn(
                        'min-h-12 min-w-12 cursor-pointer px-1.5 text-xs font-bold transition-colors',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        isCurrent
                          ? 'bg-primary-soft text-primary-strong'
                          : 'text-foreground hover:bg-surface',
                      )}
                    >
                      {preset.label} {selectedUnit.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : weighed ? (
          <div className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-xl border border-border bg-surface/50">
            {WEIGHED_QUICK_AMOUNTS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => onSetQuantity(product, selectedUnit.id, preset.value)}
                className="min-h-12 min-w-12 cursor-pointer px-1.5 text-xs font-bold text-foreground transition-colors hover:bg-primary-soft/60 hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-ring"
              >
                + {preset.label} {selectedUnit.name}
              </button>
            ))}
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="w-full gap-1.5 border border-primary/25 bg-primary-soft/60 text-sm font-bold text-primary-strong hover:bg-primary hover:text-primary-foreground"
            onClick={() => onSetQuantity(product, selectedUnit.id, '1')}
          >
            <Plus aria-hidden className="size-4" />
            Tambah ke keranjang
          </Button>
        )}
      </div>
    </article>
  );
}

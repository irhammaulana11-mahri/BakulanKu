'use client';

import {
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
import { Card, CardTitle } from '@/components/ui/card';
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
  'inline-flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-40';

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
    <Card className={cn(!anyAvailable ? 'bg-surface' : currentQty ? 'border-primary/50 ring-1 ring-primary/20' : '')}>
      <article className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <ProductPhoto url={product.photoId ? publicPhotoUrl(slug, product.id, product.photoId) : null} name={product.name} className="size-20" />
          <div className="min-w-0 flex-1">
            <CardTitle className="break-words">{product.name}</CardTitle>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-xl font-extrabold tabular-nums text-foreground">
                {formatRupiah(priced?.unitPrice ?? selectedUnit.price)}
              </span>
              <span className="text-sm font-semibold text-muted-foreground">
                / {selectedUnit.name}
                {unitContent ? ` (${unitContent})` : ''}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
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
          <p className="text-sm font-medium text-muted-foreground">
            Grosir {formatRupiah(selectedUnit.wholesale.price)} / {selectedUnit.name} mulai{' '}
            {formatQuantity(selectedUnit.wholesale.minQuantity, selectedUnit.name)}
          </p>
        )}

        {product.units.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={`Pilih satuan ${product.name}`}>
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
                    'inline-flex min-h-12 min-w-12 items-center gap-1.5 rounded-full border-2 px-3.5 text-sm font-bold transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    active
                      ? 'border-foreground bg-foreground text-background'
                      : unit.available
                        ? 'border-muted-foreground bg-card text-foreground hover:bg-accent'
                        : 'border-dashed border-muted-foreground bg-surface text-muted-foreground hover:bg-accent',
                  )}
                >
                  <span>{unit.name}</span>
                  {content && <span className="text-xs font-semibold">({content})</span>}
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

        {!anyAvailable ? null : !selectedUnit.available ? (
          <p className="rounded-lg bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-strong">
            Satuan ini sedang habis. Pilih satuan lain jika tersedia.
          </p>
        ) : !acceptingOrders ? null : currentQty ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={stepButtonClass}
                  aria-label={`Kurangi ${formatQuantity(step, selectedUnit.name)}`}
                  onClick={() => stepBy('down')}
                >
                  <Minus aria-hidden className="size-5" />
                </button>
                <span className="min-w-20 text-center text-base font-extrabold tabular-nums">
                  {formatQuantity(currentQty, selectedUnit.name)}
                </span>
                <button
                  type="button"
                  className={stepButtonClass}
                  aria-label={`Tambah ${formatQuantity(step, selectedUnit.name)}`}
                  onClick={() => stepBy('up')}
                >
                  <Plus aria-hidden className="size-5" />
                </button>
              </div>
              {priced && (
                <span className="text-right text-base font-extrabold tabular-nums text-primary-strong">
                  {formatRupiah(priced.total)}
                </span>
              )}
            </div>

            {weighed && (
              <div className="grid grid-cols-3 gap-2">
                {WEIGHED_QUICK_AMOUNTS.map((preset) => {
                  const isCurrent = parseQuantity(currentQty) === parseQuantity(preset.value);
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      aria-pressed={isCurrent}
                      onClick={() => onSetQuantity(product, selectedUnit.id, preset.value)}
                      className={cn(
                        'min-h-12 rounded-lg border-2 px-2 text-sm font-bold transition-colors',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        isCurrent
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-muted-foreground bg-card text-foreground hover:bg-accent',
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
          <div className="grid grid-cols-3 gap-2">
            {WEIGHED_QUICK_AMOUNTS.map((preset) => (
              <Button
                key={preset.value}
                type="button"
                variant="outline"
                onClick={() => onSetQuantity(product, selectedUnit.id, preset.value)}
                className="px-2"
              >
                {preset.label} {selectedUnit.name}
              </Button>
            ))}
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => onSetQuantity(product, selectedUnit.id, '1')}
          >
            <Plus aria-hidden />
            Tambah ke keranjang
          </Button>
        )}
      </article>
    </Card>
  );
}

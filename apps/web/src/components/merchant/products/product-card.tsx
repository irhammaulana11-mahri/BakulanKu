'use client';

import { formatDurationHours } from '@bakulanku/shared';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { photoUrl } from '@/lib/products/photo';
import { KIND_LABELS, formatStockAmount, priceLabel, stockLevel, type Product } from '@/lib/products/list';
import { cn } from '@/lib/utils';
import { ProductThumbnail } from './product-thumbnail';

export const STOCK_BADGES = {
  habis: { label: 'Stok habis', tone: 'warning' },
  menipis: { label: 'Stok menipis', tone: 'warning' },
} as const;

export function ProductCard({ product, categoryName, lowStockAlert, storeId, onPreview }: {
  product: Product;
  storeId: string;
  categoryName?: string;
  lowStockAlert: boolean;
  onPreview: (product: Product) => void;
}) {
  const level = stockLevel(product, { lowStockAlert });
  const stockTone = level && level !== 'aman' ? 'warning' : 'success';
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={() => onPreview(product)}
        className={cn(
          'flex min-h-24 w-full cursor-pointer items-start gap-3.5 rounded-2xl border border-border bg-card p-4 text-left shadow-card transition-[border-color,box-shadow,background-color] hover:border-primary/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-5',
          !product.isActive && 'bg-muted/60 text-muted-foreground',
        )}
      >
        <ProductThumbnail
          url={product.photoId ? photoUrl(storeId, product.id, product.photoId) : null}
          name={product.name}
          muted={!product.isActive}
          className="size-16 rounded-xl text-base"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className={cn('text-base font-extrabold leading-snug break-words', product.isActive ? 'text-foreground' : 'text-muted-foreground')}>
                {product.name}
              </p>
              {categoryName && (
                <p className="mt-0.5 text-xs font-medium text-muted-foreground">{categoryName}</p>
              )}
            </div>
            <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          </div>

          <p className={cn('mt-2 text-lg font-extrabold tabular-nums tracking-tight', product.isActive ? 'text-primary-strong' : 'text-muted-foreground')}>
            {priceLabel(product)}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <Badge tone="outline">{KIND_LABELS[product.kind]}</Badge>
            {product.stock !== null && (
              <Badge tone={stockTone}>Stok {formatStockAmount(product.stock, product.unit)}</Badge>
            )}
            {level && level !== 'aman' && <Badge tone={STOCK_BADGES[level].tone}>{STOCK_BADGES[level].label}</Badge>}
            {!product.isActive && <Badge>Nonaktif</Badge>}
            {!product.inStock && !product.tracksStock && <Badge tone="warning">Kosong</Badge>}
            {product.isIngredient && <Badge tone="success">Bahan baku</Badge>}
            {product.recipeCount > 0 && <Badge tone="success">Resep · {product.recipeCount} bahan</Badge>}
            {product.serviceDurationHours !== null && (
              <Badge tone="outline">Estimasi {formatDurationHours(product.serviceDurationHours)}</Badge>
            )}
          </div>
        </div>
      </button>
    </li>
  );
}

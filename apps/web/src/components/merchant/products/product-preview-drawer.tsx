'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Eye, EyeOff, Package, Pencil, Tag } from 'lucide-react';
import Link from 'next/link';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { KIND_LABELS, formatStockAmount, priceLabel, stockLevel, type Category, type Product } from '@/lib/products/list';
import { useMerchantStore, useSay } from '../merchant-store';
import { STOCK_BADGES } from './product-card';

/** The side drawer of one product: price, units, stock status and the links to detail, edit and (de)activate. */
export function ProductPreviewDrawer({ product, categoryMap, toggleError, onClose, onAskToggle }: {
  product: Product | null;
  categoryMap: Map<string, Category>;
  toggleError: string;
  onClose: () => void;
  onAskToggle: () => void;
}) {
  const say = useSay();
  const { access } = useMerchantStore();
  return (
    <PreviewDrawer
      open={product !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={product?.name ?? ''}
      subtitle={product ? `${KIND_LABELS[product.kind]} · ${product.categoryId ? (categoryMap.get(product.categoryId)?.name ?? 'Tanpa kategori') : 'Tanpa kategori'}` : undefined}
      footer={
        product ? (
          <div className="flex w-full flex-col gap-2">
            <div className={access.canEditProducts ? 'grid grid-cols-2 gap-2.5' : 'flex justify-end'}>
              <Button asChild variant="outline" className="gap-1.5">
                <Link href={`/pedagang/produk/${product.id}`}>
                  <Package aria-hidden className="size-4" />
                  Detail &amp; stok
                </Link>
              </Button>
              {access.canEditProducts && (
                <Button asChild className="gap-1.5">
                  <Link href={`/pedagang/produk/${product.id}/ubah`}>
                    <Pencil aria-hidden className="size-4" />
                    {say('Ubah barang')}
                  </Link>
                </Button>
              )}
            </div>
            {access.canEditProducts && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => onAskToggle()}
                className={
                  product.isActive
                    ? 'w-full gap-2 text-destructive hover:bg-primary-soft/40'
                    : 'w-full gap-2 text-success-strong hover:bg-success-soft/50'
                }
              >
                {product.isActive ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
                {product.isActive ? say('Nonaktifkan barang') : 'Aktifkan kembali'}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      {product && (
        <div className="space-y-5">
          <FormError message={toggleError} />

          <div className="flex flex-wrap gap-1.5">
            <Badge tone="outline">{KIND_LABELS[product.kind]}</Badge>
            {product.isActive ? <Badge tone="success">Aktif</Badge> : <Badge>Nonaktif</Badge>}
            {!product.inStock && !product.tracksStock && <Badge tone="warning">Kosong</Badge>}
            {product.isTobacco && <Badge tone="warning">Hanya kasir</Badge>}
            {product.isIngredient && <Badge tone="outline">Bahan baku</Badge>}
            {product.recipeCount > 0 && <Badge tone="outline">Resep · {product.recipeCount} bahan</Badge>}
          </div>

          <section className="rounded-2xl border bg-surface p-4">
            <dl className="divide-y">
              <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                <dt className="text-sm text-muted-foreground">Harga</dt>
                <dd className="text-base font-extrabold tabular-nums text-primary-strong">{priceLabel(product)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Tag aria-hidden className="size-3.5" />
                  Kategori
                </dt>
                <dd className="text-sm font-semibold">
                  {product.categoryId ? (categoryMap.get(product.categoryId)?.name ?? 'Tanpa kategori') : 'Tanpa kategori'}
                </dd>
              </div>
              {product.units.filter((u) => !u.isBase && u.isActive).map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-3 py-2 last:pb-0">
                  <dt className="text-sm text-muted-foreground">Per {u.name}</dt>
                  <dd className="text-sm font-semibold tabular-nums">
                    {u.price === null ? '-' : formatRupiah(u.price)} · isi {u.content.replace('.', ',')} {product.unit}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="preview-stok" className="rounded-2xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-2 border-b pb-2.5">
              <h3 id="preview-stok" className="text-sm font-extrabold">Status Stok</h3>
              {product.tracksStock ? (() => {
                const level = stockLevel(product, access);
                const badge = level && level !== 'aman' ? STOCK_BADGES[level] : null;
                return (
                  <Badge tone={badge ? badge.tone : 'success'}>
                    {badge ? badge.label : 'Stok aman'}
                  </Badge>
                );
              })() : (
                <Badge tone={product.inStock ? 'success' : 'warning'}>
                  {product.inStock ? 'Tersedia' : 'Kosong'}
                </Badge>
              )}
            </div>
            <dl className="divide-y text-sm">
              <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                <dt className="text-muted-foreground">Pencatatan stok</dt>
                <dd className="font-bold tabular-nums">
                  {product.tracksStock
                    ? formatStockAmount(product.stock ?? '0', product.unit)
                    : 'Tidak dicatat (manual)'}
                </dd>
              </div>
              {product.tracksStock && product.minStock !== null && (
                <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
                  <dt className="text-muted-foreground">Batas stok menipis</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatStockAmount(product.minStock, product.unit)}
                  </dd>
                </div>
              )}
            </dl>
            <p className="mt-3 rounded-xl bg-surface px-3 py-2 text-xs text-muted-foreground">
              Untuk mencatat barang masuk, rusak, atau hitung ulang, buka halaman <strong>Detail &amp; stok</strong>.
            </p>
          </section>
        </div>
      )}
    </PreviewDrawer>
  );
}

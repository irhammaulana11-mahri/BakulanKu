'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Pencil } from 'lucide-react';
import Link from 'next/link';
import { ProductPhoto } from '@/components/product-photo';
import { photoUrl } from '@/lib/products/photo';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { fetchProduct } from '@/lib/products/fetch';
import { KIND_LABELS, priceLabel, type Category, type Product } from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { PageHeader } from '../page-header';
import { StockSection } from './stock-section';
import { useMerchantStore } from '../merchant-store';

function Facts({ product, category }: { product: Product; category: Category | undefined }) {
  const extras = product.units.filter((u) => !u.isBase && u.isActive);
  const base = product.units.find((u) => u.isBase);
  return (
    <section aria-labelledby="info-barang" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <h2 id="info-barang" className="sr-only">Info barang</h2>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="outline">{KIND_LABELS[product.kind]}</Badge>
        {!product.isActive && <Badge>Nonaktif</Badge>}
        {!product.inStock && !product.tracksStock && <Badge tone="warning">Kosong</Badge>}
        {product.isTobacco && <Badge tone="warning">Hanya kasir</Badge>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <div className="contents">
          <dt className="text-muted-foreground">Harga</dt>
          <dd className="text-right font-bold">{priceLabel(product)}</dd>
        </div>
        {base?.wholesale && (
          <div className="contents">
            <dt className="text-muted-foreground">Grosir</dt>
            <dd className="text-right">{formatRupiah(base.wholesale.price)} mulai {base.wholesale.minQuantity.replace('.', ',')} {product.unit}</dd>
          </div>
        )}
        <div className="contents">
          <dt className="text-muted-foreground">Kategori</dt>
          <dd className="text-right">{category?.name ?? 'Tanpa kategori'}</dd>
        </div>
        {extras.map((u) => (
          <div key={u.id} className="contents">
            <dt className="text-muted-foreground">Per {u.name}</dt>
            <dd className="text-right">
              {u.price === null ? '-' : formatRupiah(u.price)} · isi {u.content.replace('.', ',')} {product.unit}
              {u.wholesale && <span className="block text-sm text-muted-foreground">grosir {formatRupiah(u.wholesale.price)} mulai {u.wholesale.minQuantity} {u.name}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ProductDetailScreen({ productId }: { productId: string }) {
  const { store, access } = useMerchantStore();
  const loaded = useLoad((signal) => fetchProduct(store.storeId, productId, signal), `${store.storeId}:${productId}`);
  const product = loaded.data?.product ?? null;

  let body;
  if (loaded.error) body = <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />;
  else if (!loaded.data) body = <StatusBlock kind="loading" title="Memuat barang…" />;
  else if (!product) body = <StatusBlock kind="error" title="Barang tidak ditemukan" description="Mungkin sudah dihapus dari daftar." />;
  else {
    const { categories } = loaded.data;
    body = (
      <div className="flex flex-col gap-4">
        <ProductPhoto url={product.photoId ? photoUrl(store.storeId, product.id, product.photoId) : null} name={product.name} className="size-40 self-center" />
        <Facts product={product} category={loaded.data.categories.find((c) => c.id === product.categoryId)} />
        {access.canEditProducts && (
          <Button asChild variant="outline">
            <Link href={`/pedagang/produk/${product.id}/ubah`}><Pencil aria-hidden />Ubah barang</Link>
          </Button>
        )}
        <StockSection
          storeId={store.storeId}
          product={product}
          access={access}
          onStock={(stock) => loaded.setData({ categories, product: { ...product, stock } })}
        />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 pb-24">
      <PageHeader title={product?.name ?? 'Barang'} backHref="/pedagang/produk" />
      {body}
    </main>
  );
}

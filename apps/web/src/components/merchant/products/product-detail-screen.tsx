'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Eye, EyeOff, Package, Pencil, Tag } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { photoUrl } from '@/lib/products/photo';
import { ProductThumbnail } from './product-thumbnail';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { fetchProduct } from '@/lib/products/fetch';
import { KIND_LABELS, priceLabel, type Category, type Product } from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { PageHeader } from '../page-header';
import { StockSection } from './stock-section';
import { useMerchantStore, useSay } from '../merchant-store';

function Facts({ product, category }: { product: Product; category: Category | undefined }) {
  const extras = product.units.filter((u) => !u.isBase && u.isActive);
  const base = product.units.find((u) => u.isBase);
  return (
    <section aria-labelledby="info-barang" className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5">
        <div className="flex items-center gap-2">
          <Package aria-hidden className="size-4 text-primary-strong" />
          <h2 id="info-barang" className="text-base font-extrabold">Informasi &amp; Harga</h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="outline">{KIND_LABELS[product.kind]}</Badge>
          {product.isActive ? <Badge tone="success">Aktif</Badge> : <Badge>Nonaktif</Badge>}
          {!product.inStock && !product.tracksStock && <Badge tone="warning">Kosong</Badge>}
          {product.isTobacco && <Badge tone="warning">Hanya kasir</Badge>}
        </div>
      </div>

      <dl className="divide-y">
        <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
          <dt className="text-sm text-muted-foreground">Harga</dt>
          <dd className="text-right text-base font-extrabold tabular-nums text-primary-strong">{priceLabel(product)}</dd>
        </div>
        {base?.wholesale && (
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-sm text-muted-foreground">Grosir</dt>
            <dd className="text-right text-sm font-semibold tabular-nums">
              {formatRupiah(base.wholesale.price)} mulai {base.wholesale.minQuantity.replace('.', ',')} {product.unit}
            </dd>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
          <dt className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Tag aria-hidden className="size-3.5" />
            Kategori
          </dt>
          <dd className="text-right text-sm font-semibold">{category?.name ?? 'Tanpa kategori'}</dd>
        </div>
        {extras.map((u) => (
          <div key={u.id} className="flex items-start justify-between gap-4 py-2.5 last:pb-0">
            <dt className="text-sm text-muted-foreground">Per {u.name}</dt>
            <dd className="text-right text-sm font-semibold tabular-nums">
              {u.price === null ? '-' : formatRupiah(u.price)} · isi {u.content.replace('.', ',')} {product.unit}
              {u.wholesale && (
                <span className="block text-xs font-normal text-muted-foreground">
                  grosir {formatRupiah(u.wholesale.price)} mulai {u.wholesale.minQuantity} {u.name}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ProductDetailScreen({ productId }: { productId: string }) {
  const say = useSay();
  const { store, access } = useMerchantStore();
  const loaded = useLoad((signal) => fetchProduct(store.storeId, productId, signal), `${store.storeId}:${productId}`);
  const product = loaded.data?.product ?? null;
  const [notice, setNotice] = useState('');
  const [toggleError, setToggleError] = useState('');
  const [confirmToggle, setConfirmToggle] = useState(false);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('notice');
    if (param) {
      setNotice(param);
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  async function toggleActive() {
    if (!product || !loaded.data) return;
    setToggling(true);
    setToggleError('');
    try {
      const nextActive = !product.isActive;
      await api.request('updateProduct', {
        params: { storeId: store.storeId, productId: product.id },
        body: { isActive: nextActive },
      });
      loaded.setData({
        categories: loaded.data.categories,
        product: { ...product, isActive: nextActive },
      });
      setNotice(nextActive ? `${product.name} diaktifkan kembali.` : `${product.name} dinonaktifkan dari katalog.`);
      setConfirmToggle(false);
    } catch (failure) {
      setToggleError(errorMessage(failure));
      setConfirmToggle(false);
    } finally {
      setToggling(false);
    }
  }

  let body;
  if (loaded.error) body = <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />;
  else if (!loaded.data) body = <StatusBlock kind="loading" title={say("Memuat barang…")} />;
  else if (!product) body = <StatusBlock kind="error" title={say("Barang tidak ditemukan")} description="Mungkin sudah dihapus dari daftar." />;
  else {
    const { categories } = loaded.data;
    body = (
      <div className="space-y-5">
        <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
        <FormError message={toggleError} />

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            {/* Hero Summary Card */}
            <section className="rounded-2xl border bg-card p-5 shadow-card">
              <div className="flex items-start gap-4">
                <ProductThumbnail
                  url={product.photoId ? photoUrl(store.storeId, product.id, product.photoId) : null}
                  name={product.name}
                  muted={!product.isActive}
                  className="size-24 rounded-2xl text-2xl sm:size-28"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="outline">{KIND_LABELS[product.kind]}</Badge>
                    {product.isActive ? <Badge tone="success">Aktif</Badge> : <Badge>Nonaktif</Badge>}
                    {product.isTobacco && <Badge tone="warning">Hanya kasir</Badge>}
                  </div>
                  <h2 className="text-lg font-extrabold leading-snug text-foreground break-words">{product.name}</h2>
                  <p className="text-xl font-extrabold tabular-nums text-primary-strong">{priceLabel(product)}</p>
                </div>
              </div>
            </section>

            <Facts product={product} category={categories.find((c) => c.id === product.categoryId)} />

            {access.canEditProducts && (
              <div className="grid grid-cols-1 gap-2.5 rounded-2xl border bg-card p-4 shadow-card sm:grid-cols-2">
                <Button asChild className="gap-2">
                  <Link href={`/pedagang/produk/${product.id}/ubah`}>
                    <Pencil aria-hidden className="size-4" />
                    {say('Ubah barang')}
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmToggle(true)}
                  className={
                    product.isActive
                      ? 'gap-2 border-border text-destructive hover:bg-primary-soft/40'
                      : 'gap-2 border-border text-success-strong hover:bg-success-soft/50'
                  }
                >
                  {product.isActive ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
                  {product.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                </Button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border bg-card p-5 shadow-card lg:col-span-7">
            <StockSection
              storeId={store.storeId}
              product={product}
              access={access}
              onStock={(stock) => loaded.setData({ categories, product: { ...product, stock } })}
            />
          </div>
        </div>

        <ConfirmDialog
          open={confirmToggle}
          title={product.isActive ? `Nonaktifkan ${product.name}?` : `Aktifkan ${product.name}?`}
          description={
            product.isActive
              ? say('Barang tidak akan tampil di katalog pembeli, tetapi riwayat pesanan dan kas tetap tersimpan.')
              : say('Barang akan kembali tampil dan bisa dipesan oleh pembeli.')
          }
          confirmLabel={product.isActive ? 'Ya, nonaktifkan' : 'Ya, aktifkan'}
          cancelLabel="Batal"
          tone={product.isActive ? 'destructive' : 'default'}
          loading={toggling}
          onCancel={() => setConfirmToggle(false)}
          onConfirm={toggleActive}
        />
      </div>
    );
  }

  return (
    <main className="w-full pb-24 lg:pb-4">
      <PageHeader
        title={product?.name ?? say('Barang')}
        subtitle={`Rincian harga, satuan, dan keluar masuk stok di ${store.name}.`}
        backHref="/pedagang/produk"
      />
      {body}
    </main>
  );
}

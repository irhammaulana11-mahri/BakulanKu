'use client';

import { formatDurationHours, formatRupiah } from '@bakulanku/shared';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Tags,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { ProductPhoto } from '@/components/product-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { fetchCatalog } from '@/lib/products/fetch';
import { photoUrl } from '@/lib/products/photo';
import {
  KIND_LABELS, RECIPE_GOODS, filterProducts, formatStockAmount, priceLabel, stockLevel, type Category, type CategoryFilter, type Product, type TypeFilter,
} from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { PageHeader } from '../page-header';
import { useMerchantStore, useSay } from '../merchant-store';

const STOCK_BADGES = {
  habis: { label: 'Stok habis', tone: 'warning' },
  menipis: { label: 'Stok menipis', tone: 'warning' },
} as const;

function ProductCard({ product, categoryName, lowStockAlert, storeId, onPreview }: {
  product: Product;
  storeId: string;
  categoryName?: string;
  lowStockAlert: boolean;
  onPreview: (product: Product) => void;
}) {
  const level = stockLevel(product, { lowStockAlert });
  return (
    <li>
      <button
        type="button"
        onClick={() => onPreview(product)}
        className={cn(
          'flex min-h-16 w-full cursor-pointer items-center gap-3 p-4 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring',
          !product.isActive && 'bg-muted/50 text-muted-foreground',
        )}
      >
        <ProductPhoto url={product.photoId ? photoUrl(storeId, product.id, product.photoId) : null} name={product.name} className="size-14" />
        <div className="min-w-0 flex-1">
          <p className="font-bold break-words">{product.name}</p>
          <p className="text-sm text-muted-foreground">
            {priceLabel(product)}
            {categoryName && <> · {categoryName}</>}
            {product.stock !== null && <> · Stok {formatStockAmount(product.stock, product.unit)}</>}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge tone="outline">{KIND_LABELS[product.kind]}</Badge>
            {product.isIngredient && <Badge tone="success">Bahan baku</Badge>}
            {product.recipeCount > 0 && <Badge tone="success">Resep · {product.recipeCount} bahan</Badge>}
            {product.serviceDurationHours !== null && (
              <Badge tone="outline">Estimasi {formatDurationHours(product.serviceDurationHours)}</Badge>
            )}
            {!product.isActive && <Badge>Nonaktif</Badge>}
            {!product.inStock && !product.tracksStock && <Badge tone="warning">Kosong</Badge>}
            {level && level !== 'aman' && <Badge tone={STOCK_BADGES[level].tone}>{STOCK_BADGES[level].label}</Badge>}
          </div>
        </div>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

export function ProductListScreen({ initialStockFilter = 'semua' }: { initialStockFilter?: 'semua' | 'perhatian' }) {
  const say = useSay();
  const { store, access } = useMerchantStore();
  const wide = useWide();
  const catalog = useLoad((signal) => fetchCatalog(store.storeId, signal), store.storeId);
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState<CategoryFilter>('semua');
  const [notice, setNotice] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirmToggle, setConfirmToggle] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState('');

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('notice');
    if (param) {
      setNotice(param);
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const products = useMemo(() => catalog.data?.products ?? [], [catalog.data]);
  const categories = useMemo(() => catalog.data?.categories ?? [], [catalog.data]);
  const categoryMap = useMemo(() => new Map<string, Category>(categories.map((c) => [c.id, c])), [categories]);
  const previewProduct = useMemo(() => products.find((p) => p.id === previewId) ?? null, [products, previewId]);

  // Raw materials are not sold, so they stay out of the active-product quota.
  const activeCount = products.filter((p) => p.isActive && !p.isIngredient).length;
  const ingredientCount = products.filter((p) => p.isIngredient).length;
  const lowOrEmptyCount = products.filter((p) => {
    const level = stockLevel(p, { lowStockAlert: access.lowStockAlert });
    return (level && level !== 'aman') || (!p.inStock && !p.tracksStock);
  }).length;

  const atLimit = access.productLimit !== null && activeCount >= access.productLimit;
  const canAdd = access.canEditProducts && !atLimit;
  const hasDailyPrices = products.some((p) => p.isActive && !p.isIngredient && p.kind !== 'kemasan');

  const [stockFilter, setStockFilter] = useState<'semua' | 'aktif' | 'perhatian'>(initialStockFilter);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('semua');
  const profile = useLoad((signal) => api.request('getStoreProfile', { params: { storeId: store.storeId }, signal }), access.canEditProducts ? store.storeId : null);
  const recipeStore = profile.data != null && RECIPE_GOODS.includes(profile.data.goodsCategory ?? '');
  const showTypeFilter = ingredientCount > 0 || recipeStore;

  const filtered = useMemo(() => {
    const base = filterProducts(products, { q, categoryId, type: typeFilter });
    if (stockFilter === 'aktif') return base.filter((p) => p.isActive);
    if (stockFilter === 'perhatian') {
      return base.filter((p) => {
        const level = stockLevel(p, { lowStockAlert: access.lowStockAlert });
        return (level && level !== 'aman') || (!p.inStock && !p.tracksStock);
      });
    }
    return base;
  }, [products, q, categoryId, typeFilter, stockFilter, access.lowStockAlert]);
  const paged = useClientPagination(filtered, 10);

  const usedCategories = categories.filter((c) => products.some((p) => p.categoryId === c.id));
  const hasUncategorized = products.some((p) => !p.categoryId);

  async function toggleActive() {
    if (!previewProduct) return;
    setToggling(true);
    setToggleError('');
    try {
      const nextActive = !previewProduct.isActive;
      await api.request('updateProduct', {
        params: { storeId: store.storeId, productId: previewProduct.id },
        body: { isActive: nextActive },
      });
      setNotice(nextActive ? `${previewProduct.name} diaktifkan kembali.` : `${previewProduct.name} dinonaktifkan dari katalog.`);
      setConfirmToggle(false);
      setPreviewId(null);
      catalog.reload();
    } catch (failure) {
      setToggleError(errorMessage(failure));
      setConfirmToggle(false);
    } finally {
      setToggling(false);
    }
  }

  return (
    <main className="w-full space-y-6 pb-24 lg:pb-4">
      <PageHeader
        title={say("Produk")}
        subtitle={say(`Kelola daftar barang, harga jual, dan stok lapak ${store.name}.`)}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {hasDailyPrices && (
              <Button asChild variant="ghost" className="gap-2 border border-border bg-card text-sm text-foreground hover:bg-surface">
                <Link href="/pedagang/produk/harga">
                  <Tags aria-hidden className="size-4 text-primary-strong" />
                  Harga hari ini
                </Link>
              </Button>
            )}
            <Button type="button" variant="ghost" loading={catalog.loading} onClick={catalog.reload} className="gap-2 border border-border bg-card text-sm text-foreground hover:bg-surface">
              <RefreshCw aria-hidden className="size-4" />
              <span className="sr-only min-[420px]:not-sr-only">Segarkan</span>
            </Button>
            {canAdd && (
              <Button asChild className="gap-1.5 text-sm">
                <Link href="/pedagang/produk/baru">
                  <Plus aria-hidden className="size-4" />
                  {say('Tambah barang')}
                </Link>
              </Button>
            )}
          </div>
        }
      />

      {catalog.data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          <AdminStatCard
            icon={Package}
            label="Total produk"
            value={products.length}
            hint={access.productLimit !== null ? `Batas paket: ${access.productLimit} aktif` : 'Semua kategori lapak'}
            tone="primary"
            active={stockFilter === 'semua'}
            onClick={() => { setStockFilter('semua'); paged.setPage(1); }}
          />
          <AdminStatCard
            icon={CheckCircle2}
            label="Produk aktif"
            value={activeCount}
            hint={atLimit ? 'Batas paket Pemula penuh' : 'Siap dijual di katalog'}
            tone={atLimit ? 'warning' : 'success'}
            active={stockFilter === 'aktif'}
            onClick={() => { setStockFilter('aktif'); paged.setPage(1); }}
          />
          <AdminStatCard
            icon={AlertTriangle}
            label="Perlu perhatian stok"
            value={lowOrEmptyCount}
            hint="Stok menipis, habis, atau kosong"
            tone={lowOrEmptyCount > 0 ? 'warning' : 'neutral'}
            className="col-span-2 sm:col-span-1"
            active={stockFilter === 'perhatian'}
            onClick={() => { setStockFilter('perhatian'); paged.setPage(1); }}
          />
        </div>
      )}

      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      {recipeStore && ingredientCount === 0 && access.canEditProducts && (
        <section className="rounded-2xl border border-primary/20 bg-primary-soft p-4 text-primary-strong">
          <h2 className="font-extrabold">Atur bahan dan resep menu Anda</h2>
          <p className="mt-1 text-sm">Catat bahan baku seperti tepung atau susu, lalu isi resep tiap menu. Stok bahan berkurang otomatis saat menu terjual dan perkiraan modal per porsi terhitung sendiri.</p>
          <Button asChild variant="ghost" className="mt-3 border border-primary/30 bg-card text-primary-strong">
            <Link href="/pedagang/produk/baru"><Plus aria-hidden className="size-4" />Tambah bahan baku</Link>
          </Button>
        </section>
      )}

      {catalog.error ? (
        <ErrorBlock error={catalog.error} onRetry={catalog.reload} retrying={catalog.loading} />
      ) : !catalog.data ? (
        <StatusBlock kind="loading" title={say("Memuat barang…")} />
      ) : products.length === 0 ? (
        <StatusBlock
          kind="empty"
          title={say("Belum ada barang")}
          description={access.canEditProducts ? say('Tambahkan barang yang Anda jual. Harga bisa diubah kapan saja.') : say('Pemilik lapak belum menambahkan barang.')}
          action={canAdd && <Button asChild><Link href="/pedagang/produk/baru"><Plus aria-hidden />{say('Tambah barang')}</Link></Button>}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex flex-col gap-3 border-b bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <label htmlFor="product-search" className="sr-only">{say('Cari barang')}</label>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="product-search"
                type="search"
                autoComplete="off"
                title={say("Cari barang atau kategori")}
                value={q}
                onChange={(event) => {
                  setQ(event.target.value);
                  paged.setPage(1);
                }}
                placeholder={say("Cari barang atau kategori…")}
                className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => { setQ(''); paged.setPage(1); }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                >
                  <X aria-hidden className="size-4" />
                </button>
              )}
            </div>

            <div className="w-full sm:w-auto sm:min-w-48">
              <label htmlFor="product-category-filter" className="sr-only">{say('Filter kategori barang')}</label>
              <select
                id="product-category-filter"
                title={say("Filter berdasarkan kategori barang")}
                value={categoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value as CategoryFilter);
                  paged.setPage(1);
                }}
                className="h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                <option value="semua">Semua kategori</option>
                {usedCategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
                {hasUncategorized && <option value="tanpa">Tanpa kategori</option>}
              </select>
            </div>

            {showTypeFilter && (
              <div className="w-full sm:w-auto sm:min-w-44">
                <label htmlFor="product-type-filter" className="sr-only">{say('Filter jenis barang')}</label>
                <select
                  id="product-type-filter"
                  title={say("Tampilkan barang dijual atau bahan baku")}
                  value={typeFilter}
                  onChange={(event) => {
                    setTypeFilter(event.target.value as TypeFilter);
                    paged.setPage(1);
                  }}
                  className="h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none"
                >
                  <option value="semua">Semua jenis</option>
                  <option value="dijual">Produk dijual</option>
                  <option value="bahan">Bahan baku</option>
                </select>
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="p-4">
              <StatusBlock kind="empty" title={say("Tidak ada barang yang cocok")} description="Coba kata lain atau pilih Semua kategori." />
            </div>
          ) : wide ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <caption className="sr-only">Daftar produk lapak</caption>
                <thead className="border-b bg-surface">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">{say('Barang')}</th>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Kategori</th>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Harga</th>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Stok</th>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Status</th>
                    <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {paged.pageItems.map((product) => {
                    const level = stockLevel(product, { lowStockAlert: access.lowStockAlert });
                    const cat = product.categoryId ? categoryMap.get(product.categoryId)?.name : undefined;
                    return (
                      <tr key={product.id} className={cn('transition-colors hover:bg-surface/80', !product.isActive && 'bg-muted/40 text-muted-foreground')}>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              setToggleError('');
                              setPreviewId(product.id);
                            }}
                            className="cursor-pointer text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            {product.name}
                          </button>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{KIND_LABELS[product.kind]}</span>
                        </td>
                        <td className="px-4 py-3 text-sm">{cat ?? 'Tanpa kategori'}</td>
                        <td className="px-4 py-3 text-sm font-bold tabular-nums whitespace-nowrap">{priceLabel(product)}</td>
                        <td className="px-4 py-3 text-sm tabular-nums whitespace-nowrap">
                          {product.stock !== null ? formatStockAmount(product.stock, product.unit) : 'Tidak dicatat'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-wrap gap-1.5">
                            {product.isActive ? <Badge tone="success">Aktif</Badge> : <Badge>Nonaktif</Badge>}
                            {product.isIngredient && <Badge tone="outline">Bahan baku</Badge>}
                            {product.recipeCount > 0 && <Badge tone="outline">Resep · {product.recipeCount} bahan</Badge>}
                            {!product.inStock && !product.tracksStock && <Badge tone="warning">Kosong</Badge>}
                            {level && level !== 'aman' && <Badge tone={STOCK_BADGES[level].tone}>{STOCK_BADGES[level].label}</Badge>}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Pratinjau ${product.name}`}
                              title="Pratinjau detail"
                              onClick={() => {
                                setToggleError('');
                                setPreviewId(product.id);
                              }}
                              className="size-10 text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
                            >
                              <Eye aria-hidden className="size-4" />
                            </Button>
                            {access.canEditProducts && (
                              <Button asChild variant="ghost" size="icon" className="size-10 text-muted-foreground hover:bg-primary-soft hover:text-primary-strong">
                                <Link href={`/pedagang/produk/${product.id}/ubah`} aria-label={`Ubah ${product.name}`} title={say("Ubah barang")}>
                                  <Pencil aria-hidden className="size-4" />
                                </Link>
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="divide-y">
              {paged.pageItems.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  storeId={store.storeId}
                  categoryName={p.categoryId ? categoryMap.get(p.categoryId)?.name : undefined}
                  lowStockAlert={access.lowStockAlert}
                  onPreview={(item) => {
                    setToggleError('');
                    setPreviewId(item.id);
                  }}
                />
              ))}
            </ul>
          )}

          <TablePagination
            embedded
            page={paged.page}
            pageSize={paged.pageSize}
            totalPages={paged.totalPages}
            totalItems={paged.totalItems}
            startIndex={paged.startIndex}
            endIndex={paged.endIndex}
            onPageChange={paged.setPage}
            onPageSizeChange={paged.setPageSize}
          />
        </div>
      )}

      {/* Product Preview Drawer */}
      <PreviewDrawer
        open={previewProduct !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewId(null);
        }}
        title={previewProduct?.name ?? ''}
        subtitle={previewProduct ? `${KIND_LABELS[previewProduct.kind]} · ${previewProduct.categoryId ? (categoryMap.get(previewProduct.categoryId)?.name ?? 'Tanpa kategori') : 'Tanpa kategori'}` : undefined}
        footer={
          previewProduct ? (
            <div className="flex w-full flex-col gap-2">
              <div className={access.canEditProducts ? 'grid grid-cols-2 gap-2.5' : 'flex justify-end'}>
                <Button asChild variant="outline" className="gap-1.5">
                  <Link href={`/pedagang/produk/${previewProduct.id}`}>
                    <Package aria-hidden className="size-4" />
                    Detail &amp; stok
                  </Link>
                </Button>
                {access.canEditProducts && (
                  <Button asChild className="gap-1.5">
                    <Link href={`/pedagang/produk/${previewProduct.id}/ubah`}>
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
                  onClick={() => setConfirmToggle(true)}
                  className={
                    previewProduct.isActive
                      ? 'w-full gap-2 text-destructive hover:bg-primary-soft/40'
                      : 'w-full gap-2 text-success-strong hover:bg-success-soft/50'
                  }
                >
                  {previewProduct.isActive ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
                  {previewProduct.isActive ? say('Nonaktifkan barang') : 'Aktifkan kembali'}
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {previewProduct && (
          <div className="space-y-5">
            <FormError message={toggleError} />

            <div className="flex flex-wrap gap-1.5">
              <Badge tone="outline">{KIND_LABELS[previewProduct.kind]}</Badge>
              {previewProduct.isActive ? <Badge tone="success">Aktif</Badge> : <Badge>Nonaktif</Badge>}
              {!previewProduct.inStock && !previewProduct.tracksStock && <Badge tone="warning">Kosong</Badge>}
              {previewProduct.isTobacco && <Badge tone="warning">Hanya kasir</Badge>}
              {previewProduct.isIngredient && <Badge tone="outline">Bahan baku</Badge>}
              {previewProduct.recipeCount > 0 && <Badge tone="outline">Resep · {previewProduct.recipeCount} bahan</Badge>}
            </div>

            <section className="rounded-2xl border bg-surface p-4">
              <dl className="divide-y">
                <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                  <dt className="text-sm text-muted-foreground">Harga</dt>
                  <dd className="text-base font-extrabold tabular-nums text-primary-strong">{priceLabel(previewProduct)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Tag aria-hidden className="size-3.5" />
                    Kategori
                  </dt>
                  <dd className="text-sm font-semibold">
                    {previewProduct.categoryId ? (categoryMap.get(previewProduct.categoryId)?.name ?? 'Tanpa kategori') : 'Tanpa kategori'}
                  </dd>
                </div>
                {previewProduct.units.filter((u) => !u.isBase && u.isActive).map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-3 py-2 last:pb-0">
                    <dt className="text-sm text-muted-foreground">Per {u.name}</dt>
                    <dd className="text-sm font-semibold tabular-nums">
                      {u.price === null ? '-' : formatRupiah(u.price)} · isi {u.content.replace('.', ',')} {previewProduct.unit}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section aria-labelledby="preview-stok" className="rounded-2xl border bg-card p-4">
              <div className="mb-3 flex items-center justify-between gap-2 border-b pb-2.5">
                <h3 id="preview-stok" className="text-sm font-extrabold">Status Stok</h3>
                {previewProduct.tracksStock ? (() => {
                  const level = stockLevel(previewProduct, access);
                  const badge = level && level !== 'aman' ? STOCK_BADGES[level] : null;
                  return (
                    <Badge tone={badge ? badge.tone : 'success'}>
                      {badge ? badge.label : 'Stok aman'}
                    </Badge>
                  );
                })() : (
                  <Badge tone={previewProduct.inStock ? 'success' : 'warning'}>
                    {previewProduct.inStock ? 'Tersedia' : 'Kosong'}
                  </Badge>
                )}
              </div>
              <dl className="divide-y text-sm">
                <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                  <dt className="text-muted-foreground">Pencatatan stok</dt>
                  <dd className="font-bold tabular-nums">
                    {previewProduct.tracksStock
                      ? formatStockAmount(previewProduct.stock ?? '0', previewProduct.unit)
                      : 'Tidak dicatat (manual)'}
                  </dd>
                </div>
                {previewProduct.tracksStock && previewProduct.minStock !== null && (
                  <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
                    <dt className="text-muted-foreground">Batas stok menipis</dt>
                    <dd className="font-semibold tabular-nums">
                      {formatStockAmount(previewProduct.minStock, previewProduct.unit)}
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

      <ConfirmDialog
        open={confirmToggle && previewProduct !== null}
        title={previewProduct?.isActive ? `Nonaktifkan ${previewProduct.name}?` : `Aktifkan ${previewProduct?.name ?? ''}?`}
        description={
          previewProduct?.isActive
            ? say('Barang tidak akan tampil di katalog pembeli, tetapi riwayat pesanan dan kas tetap tersimpan.')
            : say('Barang akan kembali tampil dan bisa dipesan oleh pembeli.')
        }
        confirmLabel={previewProduct?.isActive ? 'Ya, nonaktifkan' : 'Ya, aktifkan'}
        cancelLabel="Batal"
        tone={previewProduct?.isActive ? 'destructive' : 'default'}
        loading={toggling}
        onCancel={() => setConfirmToggle(false)}
        onConfirm={toggleActive}
      />
    </main>
  );
}

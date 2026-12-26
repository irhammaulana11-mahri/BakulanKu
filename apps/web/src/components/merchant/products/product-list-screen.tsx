'use client';

import { Plus, RefreshCw, Tags } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { fetchCatalog } from '@/lib/products/fetch';
import {
  RECIPE_GOODS, filterProducts, stockLevel, type Category, type CategoryFilter, type TypeFilter,
} from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { PageHeader } from '../page-header';
import { useMerchantStore, useSay } from '../merchant-store';
import { ProductCard } from './product-card';
import { ProductListFilters } from './product-list-filters';
import { ProductPreviewDrawer } from './product-preview-drawer';
import { ProductStatCards, type StockFilter } from './product-stat-cards';

export function ProductListScreen({ initialStockFilter = 'semua' }: { initialStockFilter?: 'semua' | 'perhatian' }) {
  const say = useSay();
  const { store, access } = useMerchantStore();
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

  const [stockFilter, setStockFilter] = useState<StockFilter>(initialStockFilter);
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
            <Button type="button" variant="outline" loading={catalog.loading} onClick={catalog.reload} className="gap-2 border-border bg-card text-sm text-foreground hover:bg-surface">
              <RefreshCw aria-hidden className="size-4" />
              <span className="sr-only min-[420px]:not-sr-only">Segarkan</span>
            </Button>
            {canAdd && (
              <Button asChild className="gap-1.5 text-sm shadow-xs">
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
        <ProductStatCards
          totalCount={products.length}
          activeCount={activeCount}
          lowOrEmptyCount={lowOrEmptyCount}
          atLimit={atLimit}
          productLimit={access.productLimit}
          stockFilter={stockFilter}
          onFilter={(filter) => { setStockFilter(filter); paged.setPage(1); }}
        />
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
        <div className="space-y-4">
          <ProductListFilters
            q={q}
            onQChange={(next) => { setQ(next); paged.setPage(1); }}
            categoryId={categoryId}
            onCategoryChange={(next) => { setCategoryId(next); paged.setPage(1); }}
            typeFilter={typeFilter}
            onTypeChange={(next) => { setTypeFilter(next); paged.setPage(1); }}
            usedCategories={usedCategories}
            hasUncategorized={hasUncategorized}
            showTypeFilter={showTypeFilter}
          />


          {filtered.length === 0 ? (
            <div className="rounded-2xl border bg-card p-6 shadow-card">
              <StatusBlock kind="empty" title={say("Tidak ada barang yang cocok")} description="Coba kata lain atau pilih Semua kategori." />
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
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

          {filtered.length > 0 && (
            <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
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
        </div>
      )}

      <ProductPreviewDrawer
        product={previewProduct}
        categoryMap={categoryMap}
        toggleError={toggleError}
        onClose={() => setPreviewId(null)}
        onAskToggle={() => setConfirmToggle(true)}
      />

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

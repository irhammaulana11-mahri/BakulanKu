'use client';

import { type Quantity } from '@bakulanku/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { BrandIcon } from '@/components/brand-logo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, ApiError, type ResponseOf } from '@/lib/api';
import {
  cartLineKey,
  clearStoredCart,
  hydrateCart,
  readStoredCart,
  removeCartItem,
  setCartAllowSubstitute,
  setCartQuantity,
  summarizeCart,
  upsertCartItem,
  writeStoredCart,
  type CartItem,
  type PublicProduct,
} from '@/lib/buyer/cart';
import {
  filterPublicProducts,
  formatOpeningHours,
  whatsappStoreUrl,
} from '@/lib/buyer/catalog';
import { wordsFor } from '@/lib/terms';
import { useLoad } from '@/lib/use-load';
import { CartSheet } from './cart-sheet';
import { StoreFrontCartAside } from './store-front-cart-aside';
import { StoreFrontCartBar } from './store-front-cart-bar';
import { StoreFrontCatalog } from './store-front-catalog';
import { StoreFrontHeader } from './store-front-header';
import { StoreFrontTabs } from './store-front-tabs';
import { StoreReviews } from './store-reviews';

interface LoadedStore {
  store: ResponseOf<'getStore'>;
  catalog: ResponseOf<'listStoreProducts'>;
}

export function StoreFront({
  slug,
  initialNotFound = false,
  notFoundMessage,
}: {
  slug: string;
  initialNotFound?: boolean;
  notFoundMessage?: string;
}) {
  const { data, error, loading, reload } = useLoad<LoadedStore>(
    async (signal) => {
      const [store, catalog] = await Promise.all([
        api.request('getStore', { params: { slug }, signal }),
        api.request('listStoreProducts', { params: { slug }, query: { limit: 100 }, signal }),
      ]);
      return { store, catalog };
    },
    initialNotFound ? null : slug,
  );
  const say = wordsFor(data?.store.goodsCategory);

  const [extraItems, setExtraItems] = useState<PublicProduct[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<unknown>(null);

  const [categoryId, setCategoryId] = useState('semua');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<'katalog' | 'ulasan'>('katalog');
  const [cartOpen, setCartOpen] = useState(false);
  // "Tambah barang" from an order page brings the order here as ?tambah=<id>#t=<token>.
  const [addTo, setAddTo] = useState<{ orderId: string; token: string; code: string } | null>(null);
  useEffect(() => {
    const orderId = new URLSearchParams(window.location.search).get('tambah');
    const token = new URLSearchParams(window.location.hash.slice(1)).get('t');
    const code = new URLSearchParams(window.location.search).get('kode');
    if (orderId && token && code) setAddTo({ orderId, token, code });
  }, []);

  // Sync extra pagination cursor whenever initial catalog loads.
  useEffect(() => {
    setExtraItems([]);
    setNextCursor(data?.catalog.nextCursor ?? null);
    setLoadMoreError(null);
  }, [data]);

  // Restore saved cart for this store after mount so SSR and first paint always match.
  useEffect(() => {
    setCart(readStoredCart(slug));
    setCartLoaded(true);
  }, [slug]);

  useEffect(() => {
    if (!cartLoaded) return;
    writeStoredCart(slug, cart);
  }, [slug, cart, cartLoaded]);

  const allProducts = useMemo(
    () => (data ? [...data.catalog.items, ...extraItems] : []),
    [data, extraItems],
  );

  const categories = data?.catalog.categories ?? [];
  const filteredProducts = useMemo(
    () => filterPublicProducts(allProducts, { categoryId, q: search }),
    [allProducts, categoryId, search],
  );

  const cartByLine = useMemo(() => {
    const map = new Map<string, CartItem>();
    for (const item of cart) map.set(cartLineKey(item.productId, item.unitId), item);
    return map;
  }, [cart]);

  const hydratedLines = useMemo(() => hydrateCart(cart, allProducts), [cart, allProducts]);
  const summary = useMemo(() => summarizeCart(hydratedLines), [hydratedLines]);

  const handleProductQuantity = useCallback((product: PublicProduct, unitId: string, quantity: Quantity) => {
    const unit = product.units.find((u) => u.id === unitId);
    setCart((prev) =>
      upsertCartItem(prev, {
        productId: product.id,
        unitId,
        quantity,
        fallbackName: product.name,
        fallbackUnit: unit?.name,
      }),
    );
  }, []);

  const handleCartQuantity = useCallback((productId: string, unitId: string, quantity: Quantity) => {
    setCart((prev) => setCartQuantity(prev, productId, unitId, quantity));
  }, []);

  const handleCartRemove = useCallback((productId: string, unitId: string) => {
    setCart((prev) => removeCartItem(prev, productId, unitId));
  }, []);

  const handleToggleSubstitute = useCallback((productId: string, unitId: string, allow: boolean) => {
    setCart((prev) => setCartAllowSubstitute(prev, productId, unitId, allow));
  }, []);

  const handleOrderCreated = useCallback(() => {
    setCart([]);
    clearStoredCart(slug);
  }, [slug]);

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await api.request('listStoreProducts', {
        params: { slug },
        query: { limit: 100, cursor: nextCursor },
      });
      setExtraItems((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setLoadMoreError(err);
    } finally {
      setLoadingMore(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
        <h1 className="sr-only">Halaman toko</h1>
        <StatusBlock kind="loading" title="Memuat halaman toko..." />
      </main>
    );
  }

  if (initialNotFound || error || !data) {
    const notFound = initialNotFound || (error instanceof ApiError && error.status === 404);
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-12">
        <h1 className="sr-only">Halaman toko</h1>
        {notFound ? (
          <StatusBlock
            kind="empty"
            title="Toko tidak ditemukan"
            description={error instanceof ApiError ? error.message : (notFoundMessage ?? 'Toko yang Anda cari tidak ditemukan.')}
            action={(
              <Button asChild variant="outline">
                <Link href="/">Kembali ke beranda</Link>
              </Button>
            )}
          />
        ) : (
          <ErrorBlock error={error} onRetry={reload} />
        )}
      </main>
    );
  }

  const { store } = data;
  const location = [store.stall, store.marketName].filter(Boolean).join(' · ');
  const hours = formatOpeningHours(store.openingHours);
  const waUrl = whatsappStoreUrl(store.phone);
  const categoryOptions = [
    { value: 'semua', label: 'Semua' },
    ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <LandingHeader activePath="/cari" />
      <main className={summary.lineCount > 0 ? 'mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-32 sm:px-6 lg:px-10 lg:pb-12' : 'mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-12 sm:px-6 lg:px-10'}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/cari"
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-2.5 text-sm font-bold text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <ArrowLeft aria-hidden className="size-4" />
            <span>Cari lapak lain</span>
          </Link>
        </div>
        <StoreFrontHeader store={store} location={location} hours={hours} waUrl={waUrl} say={say} />

        {/* E-Commerce 2-Column Workspace */}
        <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Tabs (Catalog / Reviews) */}
          <div className="space-y-4 lg:col-span-8">
            <StoreFrontTabs activeTab={activeTab} productCount={allProducts.length} rating={store.rating} say={say} onTab={setActiveTab} />

            {activeTab === 'katalog' ? (
              <StoreFrontCatalog
                slug={slug}
                acceptingOrders={store.isAcceptingOrders}
                say={say}
                totalCount={allProducts.length}
                filteredProducts={filteredProducts}
                categories={categories}
                categoryOptions={categoryOptions}
                categoryId={categoryId}
                search={search}
                cartByLine={cartByLine}
                hasMore={Boolean(nextCursor)}
                loadMoreError={loadMoreError}
                loadingMore={loadingMore}
                onSearch={setSearch}
                onCategory={setCategoryId}
                onReset={() => {
                  setSearch('');
                  setCategoryId('semua');
                }}
                onSetQuantity={handleProductQuantity}
                onLoadMore={handleLoadMore}
              />
            ) : (
              <section aria-labelledby="reviews-heading" className="space-y-3 rounded-2xl border bg-card p-4 shadow-card sm:p-5">
                <h2 id="reviews-heading" className="text-base font-extrabold sm:text-lg">Rating & ulasan pembeli</h2>
                <StoreReviews slug={slug} />
              </section>
            )}
          </div>

          {/* Right: Desktop Sticky Cart Summary */}
          <StoreFrontCartAside lines={hydratedLines} summary={summary} say={say} onOpenCart={() => setCartOpen(true)} />
        </div>

        <footer className="mt-10 flex items-center justify-center gap-2 border-t pt-5 text-xs text-muted-foreground">
          <BrandIcon size={18} className="rounded-xs" />
          <span>
            Lapak online di{' '}
            <Link href="/" className="inline-flex min-h-12 items-center font-bold text-primary-strong underline-offset-4 hover:underline">
              BakulanKu
            </Link>
          </span>
        </footer>

        {/* Mobile & Tablet Sticky Cart Bar */}
        {summary.lineCount > 0 && <StoreFrontCartBar summary={summary} say={say} onOpen={() => setCartOpen(true)} />}
      </main>

      <CartSheet
        open={cartOpen}
        onOpenChange={setCartOpen}
        store={store}
        lines={hydratedLines}
        summary={summary}
        onSetQuantity={handleCartQuantity}
        onRemove={handleCartRemove}
        onToggleSubstitute={handleToggleSubstitute}
        onOrderCreated={handleOrderCreated}
        addTo={addTo}
      />
      <SiteFooter />
    </div>
  );
}

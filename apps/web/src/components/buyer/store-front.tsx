'use client';

import { formatQuantity, formatRupiah, type Quantity } from '@bakulanku/shared';
import { ArrowLeft, Clock, MapPin, MessageCircle, Search, ShoppingBag, Store } from 'lucide-react';
import Link from 'next/link';
import { BrandIcon } from '@/components/brand-logo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { cn } from '@/lib/utils';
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
import { ProductCard } from './product-card';
import { RatingBadge, StoreReviews } from './store-reviews';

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
        {/* Store Header */}
        <header className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                <Store aria-hidden className="size-6" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{store.name}</h1>
                  <Badge tone={store.isAcceptingOrders ? 'success' : 'warning'}>
                    {store.isAcceptingOrders ? 'Terima pesanan' : 'Tutup online'}
                  </Badge>
                </div>
                <div className="mt-1.5">
                  <RatingBadge average={store.rating.average} count={store.rating.count} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                  {location && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin aria-hidden className="size-3.5 shrink-0" />
                      <span>{location}</span>
                    </span>
                  )}
                  {hours && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock aria-hidden className="size-3.5 shrink-0" />
                      <span>{hours}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {!store.isAcceptingOrders && (
              <Button asChild variant="ghost" className="gap-2 border border-border bg-card text-foreground hover:bg-surface">
                <a href={waUrl} target="_blank" rel="noreferrer">
                  <MessageCircle aria-hidden className="size-4 text-primary-strong" />
                  Hubungi lewat WhatsApp
                </a>
              </Button>
            )}
          </div>

          {!store.isAcceptingOrders && (
            <p className="mt-3 rounded-xl bg-primary-soft/70 px-3.5 py-2.5 text-xs font-semibold text-primary-strong">
              {say('Sedang tidak menerima pesanan online. Anda tetap bisa melihat daftar barang atau menghubungi pedagang langsung lewat WhatsApp.')}
            </p>
          )}
        </header>

        {/* E-Commerce 2-Column Workspace */}
        <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Tabs (Catalog / Reviews) */}
          <div className="space-y-4 lg:col-span-8">
            <div
              role="tablist"
              aria-label="Tampilan toko"
              className="flex w-full items-center gap-1 rounded-xl border border-border bg-card p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'katalog'}
                onClick={() => setActiveTab('katalog')}
                className={
                  activeTab === 'katalog'
                    ? 'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground shadow-xs transition-colors'
                    : 'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface hover:text-foreground'
                }
              >
                <span>{say('Daftar Barang')}</span>
                <span
                  className={
                    activeTab === 'katalog'
                      ? 'rounded-full bg-primary-foreground/20 px-2 py-0.5 text-[11px] font-extrabold tabular-nums'
                      : 'rounded-full bg-surface px-2 py-0.5 text-[11px] font-extrabold text-muted-foreground tabular-nums'
                  }
                >
                  {allProducts.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'ulasan'}
                onClick={() => setActiveTab('ulasan')}
                className={
                  activeTab === 'ulasan'
                    ? 'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground shadow-xs transition-colors'
                    : 'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface hover:text-foreground'
                }
              >
                <span>Rating & Ulasan</span>
                {store.rating.count > 0 && store.rating.average !== null && (
                  <span
                    className={
                      activeTab === 'ulasan'
                        ? 'rounded-full bg-primary-foreground/20 px-2 py-0.5 text-[11px] font-extrabold tabular-nums'
                        : 'rounded-full bg-surface px-2 py-0.5 text-[11px] font-extrabold text-muted-foreground tabular-nums'
                    }
                  >
                    ★ {store.rating.average.toFixed(1)} ({store.rating.count})
                  </span>
                )}
              </button>
            </div>

            {activeTab === 'katalog' ? (
              <section aria-labelledby="catalog-heading" className="space-y-4">
                <div className="rounded-2xl border bg-card p-4 shadow-card">
                  <div className="flex items-center justify-between gap-2 pb-3">
                    <h2 id="catalog-heading" className="text-base font-extrabold sm:text-lg">{say('Daftar barang')}</h2>
                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                      {say(`${filteredProducts.length} barang`)}
                    </span>
                  </div>

              <div className="relative">
                <Search
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="search"
                  aria-label={say("Cari barang")}
                  placeholder="Cari cabai, kopi, beras..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-border bg-surface/50 pr-3.5 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                />
              </div>

              {categories.length > 0 && (
                <div
                  className="mt-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  role="group"
                  aria-label="Filter kategori"
                >
                  {categoryOptions.map((cat) => {
                    const active = categoryId === cat.value;
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setCategoryId(cat.value)}
                        className={cn(
                          'inline-flex min-h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors',
                          'focus-visible:outline-2 focus-visible:outline-ring',
                          active
                            ? 'border-primary bg-primary-soft/80 text-primary-strong'
                            : 'border-border bg-surface/60 text-foreground hover:bg-surface',
                        )}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {allProducts.length === 0 ? (
              <StatusBlock
                kind="empty"
                title={say("Belum ada barang yang dijual")}
                description={say("Pedagang belum menambahkan daftar barang hari ini.")}
              />
            ) : filteredProducts.length === 0 ? (
              <StatusBlock
                kind="empty"
                title={say("Tidak ada barang yang cocok")}
                description="Coba kata kunci lain atau pilih kategori Semua."
                action={(
                  <Button
                    type="button"
                    variant="ghost"
                    className="border border-border bg-card text-foreground hover:bg-surface"
                    onClick={() => {
                      setSearch('');
                      setCategoryId('semua');
                    }}
                  >
                    {say('Tampilkan semua barang')}
                  </Button>
                )}
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    cartByLine={cartByLine}
                    acceptingOrders={store.isAcceptingOrders}
                    slug={slug}
                    onSetQuantity={handleProductQuantity}
                  />
                ))}
              </div>
            )}

              {nextCursor && (
                <div className="flex flex-col gap-2">
                  {loadMoreError ? <ErrorBlock error={loadMoreError} onRetry={handleLoadMore} retrying={loadingMore} /> : null}
                  <Button
                    type="button"
                    variant="ghost"
                    loading={loadingMore}
                    onClick={handleLoadMore}
                    className="border border-border bg-card text-foreground hover:bg-surface"
                  >
                    {say('Muat barang lainnya')}
                  </Button>
                </div>
              )}
            </section>
            ) : (
              <section aria-labelledby="reviews-heading" className="space-y-3 rounded-2xl border bg-card p-4 shadow-card sm:p-5">
                <h2 id="reviews-heading" className="text-base font-extrabold sm:text-lg">Rating & ulasan pembeli</h2>
                <StoreReviews slug={slug} />
              </section>
            )}
          </div>

          {/* Right: Desktop Sticky Cart Summary */}
          <aside aria-label="Ringkasan keranjang" className="hidden lg:sticky lg:top-6 lg:col-span-4 lg:block">
            <div className="rounded-2xl border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between gap-2 border-b pb-3">
                <h2 className="text-base font-extrabold">Keranjang Belanja</h2>
                <Badge tone={summary.lineCount > 0 ? 'success' : 'neutral'}>
                  {say(`${summary.lineCount} barang`)}
                </Badge>
              </div>

              {hydratedLines.length === 0 ? (
                <div className="py-6 text-center">
                  <ShoppingBag aria-hidden className="mx-auto size-8 text-muted-foreground/60" />
                  <p className="mt-2 text-sm font-semibold text-foreground">Keranjang masih kosong</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {say('Pilih barang di sebelah kiri untuk mulai memesan.')}
                  </p>
                </div>
              ) : (
                <div className="mt-3 space-y-4">
                  <ul className="divide-y">
                    {hydratedLines.map((line) => (
                      <li key={cartLineKey(line.productId, line.unitId)} className="flex items-start justify-between gap-3 py-2.5 first:pt-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-foreground">{line.productName}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatQuantity(line.quantity, line.unitName)}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold tabular-nums">
                          {formatRupiah(line.subtotal)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex items-center justify-between border-t pt-3">
                    <span className="text-sm font-semibold text-muted-foreground">Perkiraan total</span>
                    <span className="text-lg font-extrabold tabular-nums text-primary-strong">
                      {formatRupiah(summary.estimatedTotal)}
                    </span>
                  </div>

                  <Button type="button" size="lg" className="w-full" onClick={() => setCartOpen(true)}>
                    Lanjut ke Pemesanan
                  </Button>
                </div>
              )}
            </div>
          </aside>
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
        {summary.lineCount > 0 && (
          <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur lg:hidden">
            <div className="mx-auto max-w-2xl">
              <Button
                type="button"
                className="min-h-12 w-full justify-between gap-3 rounded-xl px-4 text-sm font-bold shadow-xs"
                onClick={() => setCartOpen(true)}
              >
                <span className="flex min-w-0 items-center gap-2 whitespace-nowrap">
                  <ShoppingBag aria-hidden className="size-4 shrink-0" />
                  <span>{say(`Keranjang · ${summary.lineCount} barang`)}</span>
                </span>
                <span className="shrink-0 font-extrabold tabular-nums">{formatRupiah(summary.estimatedTotal)}</span>
              </Button>
            </div>
          </div>
        )}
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

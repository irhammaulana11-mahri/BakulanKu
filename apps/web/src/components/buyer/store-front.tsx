'use client';

import { formatRupiah, type Quantity } from '@bakulanku/shared';
import { Clock, MapPin, MessageCircle, ShoppingBag, Store } from 'lucide-react';
import Link from 'next/link';
import { BrandIcon } from '@/components/brand-logo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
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
import { useLoad } from '@/lib/use-load';
import { CartSheet } from './cart-sheet';
import { ProductCard } from './product-card';

interface LoadedStore {
  store: ResponseOf<'getStore'>;
  catalog: ResponseOf<'listStoreProducts'>;
}

export function StoreFront({ slug }: { slug: string }) {
  const { data, error, loading, reload } = useLoad<LoadedStore>(
    async (signal) => {
      const [store, catalog] = await Promise.all([
        api.request('getStore', { params: { slug }, signal }),
        api.request('listStoreProducts', { params: { slug }, query: { limit: 100 }, signal }),
      ]);
      return { store, catalog };
    },
    slug,
  );

  const [extraItems, setExtraItems] = useState<PublicProduct[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<unknown>(null);

  const [categoryId, setCategoryId] = useState('semua');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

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
      <main className="mx-auto max-w-md px-4 py-8">
        <h1 className="sr-only">Halaman toko</h1>
        <StatusBlock kind="loading" title="Memuat halaman toko..." />
      </main>
    );
  }

  if (error || !data) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-8">
        <h1 className="sr-only">Halaman toko</h1>
        {notFound ? (
          <StatusBlock
            kind="empty"
            title="Toko tidak ditemukan"
            description={error.message}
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
    <>
      <main className={summary.lineCount > 0 ? 'mx-auto max-w-md px-4 pt-5 pb-32' : 'mx-auto max-w-md px-4 pt-5 pb-10'}>
        <header className="rounded-2xl border bg-card p-4 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <Store aria-hidden className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h1 className="text-2xl font-extrabold leading-tight tracking-tight">{store.name}</h1>
                <Badge tone={store.isAcceptingOrders ? 'success' : 'warning'}>
                  {store.isAcceptingOrders ? 'Terima pesanan' : 'Tutup online'}
                </Badge>
              </div>
              <div className="mt-1.5 flex flex-col gap-1 text-sm text-muted-foreground">
                {location && (
                  <p className="flex items-center gap-1.5">
                    <MapPin aria-hidden className="size-4 shrink-0" />
                    <span>{location}</span>
                  </p>
                )}
                {hours && (
                  <p className="flex items-center gap-1.5">
                    <Clock aria-hidden className="size-4 shrink-0" />
                    <span>{hours}</span>
                  </p>
                )}
              </div>
            </div>
          </div>
          {store.isAcceptingOrders && (
            <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">
              Pesan tanpa akun · Bayar saat ambil di lapak
            </p>
          )}

          {!store.isAcceptingOrders && (
            <div className="mt-3 rounded-lg bg-primary-soft p-3 text-sm text-primary-strong">
              <p className="font-bold">Sedang tidak menerima pesanan online</p>
              <p className="mt-0.5">Anda tetap bisa lihat daftar barang, atau hubungi pedagang langsung lewat WhatsApp.</p>
              <Button asChild variant="outline" className="mt-3 w-full">
                <a href={waUrl} target="_blank" rel="noreferrer">
                  <MessageCircle aria-hidden />
                  Hubungi lewat WhatsApp
                </a>
              </Button>
            </div>
          )}
        </header>

        <section aria-labelledby="catalog-heading" className="mt-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 id="catalog-heading" className="text-lg font-extrabold">Daftar barang</h2>
            <span className="text-sm font-semibold text-muted-foreground">
              {filteredProducts.length} barang
            </span>
          </div>

          <TextField
            subtle
            label="Cari barang"
            type="search"
            placeholder="Cari cabai, kopi, beras..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          {categories.length > 0 && (
            <ChoiceChips
              legend="Kategori"
              name="catalog-category"
              options={categoryOptions}
              value={categoryId}
              onChange={setCategoryId}
            />
          )}

          {allProducts.length === 0 ? (
            <StatusBlock
              kind="empty"
              title="Belum ada barang yang dijual"
              description="Pedagang belum menambahkan daftar barang hari ini."
            />
          ) : filteredProducts.length === 0 ? (
            <StatusBlock
              kind="empty"
              title="Tidak ada barang yang cocok"
              description="Coba kata kunci lain atau pilih kategori Semua."
              action={(
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSearch('');
                    setCategoryId('semua');
                  }}
                >
                  Tampilkan semua barang
                </Button>
              )}
            />
          ) : (
            <div className="flex flex-col gap-3">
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
              <Button type="button" variant="outline" loading={loadingMore} onClick={handleLoadMore}>
                Muat barang lainnya
              </Button>
            </div>
          )}
        </section>

        <footer className="mt-8 flex items-center justify-center gap-2 border-t pt-5 text-xs text-muted-foreground">
          <BrandIcon size={18} className="rounded-xs" />
          <span>
            Lapak online di{' '}
            <Link href="/" className="inline-flex min-h-12 items-center font-bold text-primary-strong underline-offset-4 hover:underline">
              BakulanKu
            </Link>
          </span>
        </footer>

        {summary.lineCount > 0 && (
          <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur">
            <div className="mx-auto max-w-md">
              <Button
                type="button"
                size="lg"
                className="w-full justify-between shadow-xs"
                onClick={() => setCartOpen(true)}
              >
                <span className="flex items-center gap-2">
                  <ShoppingBag aria-hidden />
                  <span>Lihat keranjang ({summary.lineCount} barang)</span>
                </span>
                <span className="tabular-nums">{formatRupiah(summary.estimatedTotal)}</span>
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
      />
    </>
  );
}

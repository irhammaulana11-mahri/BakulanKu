'use client';

import { Map as MapIcon, RotateCcw } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { RADIUS_STEPS_KM, RadiusSlider } from '@/components/cari/radius-slider';
import { type Item } from '@/components/cari/search-stores-shared';
import { StoreListCard } from '@/components/cari/store-list-card';
import { StorePreviewPanel } from '@/components/cari/store-preview-panel';
import { StoresListSearch } from '@/components/cari/stores-list-search';
import { StoresMapBar } from '@/components/cari/stores-map-bar';
import { StoresResultsPanel } from '@/components/cari/stores-results-panel';
import { useBuyerLocation } from '@/components/cari/use-buyer-location';
import { useLoad } from '@/lib/use-load';

const StoresMap = dynamic(
  () => import('@/components/cari/stores-map').then((m) => m.StoresMap),
  {
    ssr: false,
    loading: () => <div className="h-full w-full bg-surface" />,
  },
);

/** Google Maps-style Cari Lapak: full-bleed map with floating search bar, filter chips, and 2-click preview. */
export function SearchStores() {
  const router = useRouter();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [marketId, setMarketId] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [more, setMore] = useState<Item[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [listOpen, setListOpen] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string>();

  const markets = useLoad((signal) => api.request('listMarkets', { signal }), 'markets');
  const location = useBuyerLocation();
  const [radiusKm, setRadiusKm] = useState<number>(RADIUS_STEPS_KM[0]);
  const [movedSlider, setMovedSlider] = useState(false);
  // Someone who types a name or picks a market is looking for that, wherever it is.
  const byDistance = !q && !marketId;
  // Three decimals is about 100 m: enough for a radius in kilometres, without sending the buyer's doorstep.
  const near = byDistance && location.coords
    ? { latitude: Number(location.coords[0].toFixed(3)), longitude: Number(location.coords[1].toFixed(3)), radiusKm }
    : null;
  const filters = { ...(q ? { q } : {}), ...(marketId ? { marketId } : {}), ...near };

  const found = useLoad(
    (signal) => api.request('searchStores', { query: filters, signal }),
    byDistance && location.pending ? null : JSON.stringify(filters),
  );

  // Words that came from the landing page: /cari?q=…
  useEffect(() => {
    const first = new URLSearchParams(window.location.search).get('q')?.trim().slice(0, 60);
    if (first) {
      setTyped(first);
      setQ(first);
      setListOpen(true);
    }
  }, []);
  useEffect(() => { setMore([]); setCursor(found.data?.nextCursor ?? null); }, [found.data]);

  const rawItems = useMemo(() => [...(found.data?.items ?? []), ...more], [found.data?.items, more]);
  const items = useMemo(
    () => (openOnly ? rawItems.filter((item) => item.isOpen === true) : rawItems),
    [rawItems, openOnly],
  );
  const selectedItem = useMemo(
    () => items.find((item) => item.slug === selectedSlug),
    [items, selectedSlug],
  );
  const hasFilter = Boolean(q || marketId || openOnly);

  function submit(event: FormEvent) {
    event.preventDefault();
    setQ(typed.trim());
    setSelectedSlug(undefined);
    setListOpen(true);
  }

  function resetFilter() {
    setTyped('');
    setQ('');
    setMarketId('');
    setOpenOnly(false);
    setSelectedSlug(undefined);
    setListOpen(false);
  }

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const next = await api.request('searchStores', { query: { ...filters, cursor } });
      setMore((prev) => [...prev, ...next.items]);
      setCursor(next.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  function handleSelectFromList(item: Item) {
    if (selectedSlug === item.slug) {
      router.push(`/${item.slug}`);
      return;
    }
    setSelectedSlug(item.slug);
    setListOpen(false);
  }

  function changeRadius(km: number) {
    setRadiusKm(km);
    setMovedSlider(true);
    setSelectedSlug(undefined);
  }

  // Nothing is fetched until the location question is settled, so say what the wait is for.
  const slider = byDistance && location.pending ? (
    <p role="status" className="rounded-2xl border border-border bg-card/95 px-4 py-3 text-xs font-bold text-foreground shadow-md backdrop-blur-md">
      Mencari lokasi Anda… Izinkan lokasi untuk melihat lapak terdekat.
    </p>
  ) : near && (
    <RadiusSlider
      value={radiusKm}
      onChange={changeRadius}
      summary={found.loading ? 'Mencari lapak…'
        : items.length === 0 ? `Belum ada lapak dalam ${radiusKm} km. Geser untuk memperluas.`
          : `${items.length}${cursor ? '+' : ''} lapak dalam ${radiusKm} km`}
    />
  );

  if (viewMode === 'list') {
    return (
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Cari lapak</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Daftar lapak aktif yang menerima pesanan lewat BakulanKu.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setViewMode('map')}
            className="gap-2"
          >
            <MapIcon aria-hidden className="size-4" />
            Lihat Peta
          </Button>
        </div>

        <StoresListSearch
          typed={typed}
          marketId={marketId}
          markets={markets.data?.items ?? []}
          onTyped={setTyped}
          onClear={() => { setTyped(''); setQ(''); }}
          onMarket={setMarketId}
          onSubmit={submit}
        />

        {slider}

        {found.error ? <ErrorBlock error={found.error} onRetry={found.reload} retrying={found.loading} />
          : !found.data ? <StatusBlock kind="loading" title="Mencari lapak…" />
            : items.length === 0 ? (
              <Card className="rounded-2xl p-6 text-center shadow-card">
                <p className="font-bold">Lapak tidak ditemukan</p>
                <p className="mt-1 text-sm text-muted-foreground">Coba kata kunci lain atau tampilkan semua lokasi.</p>
                {hasFilter && (
                  <div className="mt-4 flex justify-center">
                    <Button type="button" variant="outline" onClick={resetFilter} className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface">
                      <RotateCcw className="size-4" aria-hidden="true" />
                      Reset filter
                    </Button>
                  </div>
                )}
              </Card>
            ) : (
              <ul aria-label="Hasil pencarian lapak" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item) => (
                  <li key={item.slug}>
                    <StoreListCard item={item} />
                  </li>
                ))}
              </ul>
            )}

        {cursor && (
          <div className="flex justify-center">
            <Button type="button" variant="outline" loading={loadingMore} onClick={() => void loadMore()} className="border border-border bg-card text-foreground hover:bg-surface">
              Tampilkan lainnya
            </Button>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="relative flex-1 overflow-hidden">
      <div className="relative h-[calc(100dvh-4.5rem)] min-h-[540px] w-full">
        {/* Full-bleed Google Maps Canvas */}
        <div className="absolute inset-0">
          <StoresMap
            items={items}
            selectedSlug={selectedSlug}
            userCoords={location.coords}
            locating={location.locating}
            onLocate={location.locate}
            fitRadiusKm={near && movedSlider ? radiusKm : null}
            onSelect={(slug) => {
              setSelectedSlug(slug);
              setListOpen(false);
            }}
          />
        </div>

        {/* Floating Search Pill & Category Filter Chips (Google Maps style) */}
        <StoresMapBar
          typed={typed}
          marketId={marketId}
          markets={markets.data?.items ?? []}
          openOnly={openOnly}
          listOpen={listOpen}
          itemCount={items.length}
          hasFilter={hasFilter}
          onTyped={(value) => {
            setTyped(value);
            if (!value.trim()) setQ('');
          }}
          onClear={() => {
            setTyped('');
            setQ('');
            setSelectedSlug(undefined);
          }}
          onMarket={(value) => {
            setMarketId(value);
            setSelectedSlug(undefined);
            setListOpen(true);
          }}
          onSubmit={submit}
          onToggleOpenOnly={() => setOpenOnly((prev) => !prev)}
          onToggleList={() => setListOpen((prev) => !prev)}
          onListMode={() => setViewMode('list')}
          onReset={resetFilter}
        />

        {slider && !listOpen && !selectedItem && (
          <div className="pointer-events-auto absolute right-16 bottom-7 left-3 z-[412] sm:right-auto sm:left-4 sm:w-[390px]">
            {slider}
          </div>
        )}

        {/* Selected Store Preview Card (2nd click goes straight to store) */}
        {selectedItem && (
          <div className="pointer-events-auto absolute inset-x-3 bottom-3 z-[420] sm:left-4 sm:right-auto sm:bottom-4 sm:w-[390px]">
            <StorePreviewPanel
              item={selectedItem}
              onClose={() => setSelectedSlug(undefined)}
              onNavigate={() => router.push(`/${selectedItem.slug}`)}
            />
          </div>
        )}

        {/* Search Results Drawer (left floating panel on desktop, bottom sheet on mobile) */}
        {listOpen && !selectedItem && (
          <StoresResultsPanel
            found={found}
            items={items}
            hasMore={Boolean(cursor)}
            loadingMore={loadingMore}
            onClose={() => setListOpen(false)}
            onSelect={handleSelectFromList}
            onLoadMore={() => void loadMore()}
          />
        )}
      </div>
    </main>
  );
}

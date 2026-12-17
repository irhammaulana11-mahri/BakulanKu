'use client';

import {
  ArrowRight,
  Clock,
  ExternalLink,
  LayoutGrid,
  List,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  Search,
  Store,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { RatingBadge } from '@/components/buyer/store-reviews';
import { RADIUS_STEPS_KM, RadiusSlider } from '@/components/cari/radius-slider';
import { useBuyerLocation } from '@/components/cari/use-buyer-location';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';

const StoresMap = dynamic(
  () => import('@/components/cari/stores-map').then((m) => m.StoresMap),
  {
    ssr: false,
    loading: () => <div className="h-full w-full animate-pulse bg-surface" />,
  },
);

type Result = ResponseOf<'searchStores'>;
type Item = Result['items'][number];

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

        <Card className="rounded-2xl p-4 shadow-card">
          <form onSubmit={submit} role="search" aria-label="Cari lapak" className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={typed}
                maxLength={60}
                placeholder="Cari nama lapak, lokasi, atau barang…"
                onChange={(e) => setTyped(e.target.value)}
                className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
              {typed && (
                <button
                  type="button"
                  onClick={() => { setTyped(''); setQ(''); }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface"
                >
                  <X aria-hidden className="size-4" />
                </button>
              )}
            </div>
            <select
              aria-label="Pilih lokasi"
              value={marketId}
              onChange={(e) => setMarketId(e.target.value)}
              className="h-12 cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none sm:w-56"
            >
              <option value="">Semua lokasi</option>
              {(markets.data?.items ?? []).map((m) => (
                <option key={m.id} value={m.id}>{m.name}, {m.city}</option>
              ))}
            </select>
            <Button type="submit" className="gap-2">
              <Search aria-hidden className="size-4" />
              Cari
            </Button>
          </form>
        </Card>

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
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[410] flex flex-col gap-2.5 sm:inset-x-4 sm:top-4 lg:flex-row lg:items-center">
          <form
            onSubmit={submit}
            role="search"
            aria-label="Cari lapak di peta"
            className="pointer-events-auto flex h-12 w-full items-center gap-1.5 rounded-full border border-border bg-card/95 pr-1.5 pl-4 shadow-lg backdrop-blur-md lg:w-[390px] lg:shrink-0"
          >
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              type="search"
              value={typed}
              maxLength={60}
              autoComplete="off"
              placeholder="Cari lapak, lokasi, atau barang…"
              onChange={(e) => {
                setTyped(e.target.value);
                if (!e.target.value.trim()) setQ('');
              }}
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {typed && (
              <button
                type="button"
                onClick={() => {
                  setTyped('');
                  setQ('');
                  setSelectedSlug(undefined);
                }}
                aria-label="Hapus pencarian"
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
            <button
              type="submit"
              aria-label="Cari lapak"
              className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs transition-opacity hover:opacity-90"
            >
              <Search aria-hidden className="size-4" />
            </button>
          </form>

          {/* Floating Filter Chips */}
          <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
            <select
              aria-label="Pilih lokasi"
              value={marketId}
              onChange={(e) => {
                setMarketId(e.target.value);
                setSelectedSlug(undefined);
                setListOpen(true);
              }}
              className="h-10 max-w-[132px] shrink-0 cursor-pointer truncate rounded-full border border-border bg-card/95 px-3 text-xs font-bold text-foreground shadow-md backdrop-blur-md focus:border-primary focus:outline-none sm:max-w-none sm:px-3.5"
            >
              <option value="">Semua lokasi</option>
              {(markets.data?.items ?? []).map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOpenOnly((prev) => !prev)}
              aria-pressed={openOnly}
              className={cn(
                'inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold shadow-md backdrop-blur-md transition-colors',
                openOnly
                  ? 'border-success bg-success text-success-foreground'
                  : 'border-border bg-card/95 text-foreground hover:bg-surface',
              )}
            >
              <Clock aria-hidden className="size-3.5" />
              <span>Buka sekarang</span>
            </button>

            <button
              type="button"
              onClick={() => setListOpen((prev) => !prev)}
              aria-expanded={listOpen}
              className={cn(
                'inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold shadow-md backdrop-blur-md transition-colors',
                listOpen
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card/95 text-foreground hover:bg-surface',
              )}
            >
              <List aria-hidden className="size-3.5" />
              <span>{items.length} lapak</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card/95 px-3.5 text-xs font-bold text-foreground shadow-md backdrop-blur-md transition-colors hover:bg-surface"
            >
              <LayoutGrid aria-hidden className="size-3.5" />
              <span>Mode Daftar</span>
            </button>

            {hasFilter && (
              <button
                type="button"
                onClick={resetFilter}
                className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-card/95 px-3 text-xs font-bold text-primary-strong shadow-md backdrop-blur-md hover:bg-surface"
              >
                <RotateCcw aria-hidden className="size-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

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
          <div className="pointer-events-auto absolute inset-x-3 bottom-3 z-[415] flex max-h-[52vh] flex-col overflow-hidden rounded-2xl border border-border bg-card/95 shadow-xl backdrop-blur-md sm:top-20 sm:left-4 sm:right-auto sm:bottom-auto sm:max-h-[calc(100dvh-11rem)] sm:w-[390px]">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                {found.loading ? 'Mencari lapak…' : `${items.length} lapak ditemukan`}
              </p>
              <button
                type="button"
                aria-label="Tutup daftar hasil"
                onClick={() => setListOpen(false)}
                className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {found.error ? (
                <ErrorBlock error={found.error} onRetry={found.reload} retrying={found.loading} />
              ) : !found.data ? (
                <StatusBlock kind="loading" title="Memuat lapak…" />
              ) : items.length === 0 ? (
                <div className="py-6 text-center">
                  <p className="text-sm font-bold">Lapak tidak ditemukan</p>
                  <p className="mt-1 text-xs text-muted-foreground">Coba kata lain atau reset filter.</p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {items.map((item) => {
                    const locationText = [item.marketName, item.city && item.marketName ? item.city : null, item.stall ? item.stall : null]
                      .filter(Boolean)
                      .join(' · ');
                    const hasCoords = item.latitude !== null && item.longitude !== null;
                    return (
                      <li key={item.slug}>
                        <button
                          type="button"
                          onClick={() => handleSelectFromList(item)}
                          className="flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-surface"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-extrabold text-foreground">{item.name}</span>
                              {item.isOpen !== null && (
                                <Badge tone={item.isOpen ? 'success' : 'neutral'} className="shrink-0">
                                  {item.isOpen ? 'Buka' : 'Tutup'}
                                </Badge>
                              )}
                            </div>
                            {locationText && (
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">{locationText}</p>
                            )}
                            <p className="mt-1 text-[11px] font-semibold text-primary-strong">
                              {hasCoords ? 'Ketuk untuk lihat di peta' : 'Belum ada titik peta · ketuk untuk pratinjau'}
                            </p>
                          </div>
                          <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {cursor && (
                <div className="mt-3 flex justify-center">
                  <Button type="button" variant="outline" loading={loadingMore} onClick={() => void loadMore()} className="w-full border border-border bg-card text-foreground hover:bg-surface">
                    Muat lebih banyak
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function StorePreviewPanel({
  item,
  onClose,
  onNavigate,
}: {
  item: Item;
  onClose: () => void;
  onNavigate: () => void;
}) {
  const locationText = [item.marketName, item.city && item.marketName ? item.city : null, item.stall ? item.stall : null]
    .filter(Boolean)
    .join(' · ');
  const hasCoords = item.latitude !== null && item.longitude !== null;
  const googleMapsUrl = hasCoords ? `https://www.google.com/maps?q=${item.latitude},${item.longitude}` : null;

  return (
    <Card className="rounded-2xl border-border bg-card/95 p-4 shadow-xl backdrop-blur-md">
      <div className="flex items-start justify-between gap-3">
        <div
          role="button"
          tabIndex={0}
          onClick={onNavigate}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate();
            }
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-xl text-left transition-opacity hover:opacity-85"
        >
          <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <Store className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-extrabold text-foreground">{item.name}</h2>
              {item.isOpen !== null && (
                <Badge tone={item.isOpen ? 'success' : 'neutral'} className="shrink-0">
                  {item.isOpen ? 'Buka' : 'Tutup'}
                </Badge>
              )}
            </div>
            {locationText && (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin aria-hidden className="size-3.5 shrink-0" />
                <span className="truncate">{locationText}</span>
              </p>
            )}
            <div className="mt-1">
              <RatingBadge average={item.rating.average} count={item.rating.count} />
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Tutup pratinjau lapak"
          onClick={onClose}
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>

      {item.categories.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {item.categories.slice(0, 4).map((c) => (
            <Badge key={c} tone="neutral">{c}</Badge>
          ))}
        </div>
      )}

      {!hasCoords && (
        <p className="mt-2.5 text-xs text-muted-foreground">
          Lapak ini belum menandai titik koordinat di peta.
        </p>
      )}

      <div className={cn('mt-4 grid gap-2 border-t pt-3', googleMapsUrl ? 'grid-cols-[1fr_auto]' : 'grid-cols-1')}>
        <Button asChild className="w-full gap-2 px-4">
          <Link href={`/${item.slug}`}>
            <span>Kunjungi Lapak</span>
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </Button>
        {googleMapsUrl && (
          <Button asChild variant="outline" className="gap-1.5 border border-border bg-card px-3 text-foreground hover:bg-surface">
            <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer">
              <span>Google Maps</span>
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          </Button>
        )}
      </div>
    </Card>
  );
}

function StoreListCard({ item }: { item: Item }) {
  const locationText = [item.marketName, item.city && item.marketName ? item.city : null, item.stall ? item.stall : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={`/${item.slug}`}
      className="group flex h-full flex-col justify-between gap-4 rounded-2xl border bg-card p-5 shadow-card transition-all hover:border-primary/40 hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <Store className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold text-foreground">{item.name}</h2>
              {locationText && (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">{locationText}</span>
                </p>
              )}
              <div className="mt-1">
                <RatingBadge average={item.rating.average} count={item.rating.count} />
              </div>
            </div>
          </div>
          {item.isOpen !== null && (
            <Badge tone={item.isOpen ? 'success' : 'neutral'} className="shrink-0 gap-1">
              <Clock aria-hidden className="size-3" />
              {item.isOpen ? 'Buka' : 'Tutup'}
            </Badge>
          )}
        </div>

        {item.categories.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {item.categories.slice(0, 4).map((c) => (
              <Badge key={c} tone="neutral">{c}</Badge>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs">
        <span className="text-muted-foreground">
          {item.isAcceptingOrders ? 'Menerima pesanan online' : 'Tidak menerima pesanan online'}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-bold text-primary-strong transition-transform group-hover:translate-x-0.5">
          Kunjungi
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

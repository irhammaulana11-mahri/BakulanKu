'use client';

import { ArrowRight, Clock, LayoutGrid, Map as MapIcon, MapPin, RotateCcw, Search, Store } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, type ResponseOf } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';

const StoresMap = dynamic(
  () => import('@/components/cari/stores-map').then((m) => m.StoresMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[360px] w-full animate-pulse rounded-2xl border bg-surface sm:h-[440px] lg:h-[560px]" />
    ),
  },
);

type Result = ResponseOf<'searchStores'>;
type Item = Result['items'][number];

/** The search of stalls: one box, optionally one market. The words typed are sent to the server as they are. */
export function SearchStores() {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [marketId, setMarketId] = useState('');
  const [more, setMore] = useState<Item[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [selectedSlug, setSelectedSlug] = useState<string>();
  const markets = useLoad((signal) => api.request('listMarkets', { signal }), 'markets');
  const found = useLoad((signal) => api.request('searchStores', {
    query: { ...(q ? { q } : {}), ...(marketId ? { marketId } : {}) }, signal,
  }), `${q}|${marketId}`);

  // Words that came from the landing page: /cari?q=…
  useEffect(() => {
    const first = new URLSearchParams(window.location.search).get('q')?.trim().slice(0, 60);
    if (first) { setTyped(first); setQ(first); }
  }, []);
  useEffect(() => { setMore([]); setCursor(found.data?.nextCursor ?? null); }, [found.data]);

  const submit = (event: FormEvent) => { event.preventDefault(); setQ(typed.trim()); };
  const items = [...(found.data?.items ?? []), ...more];
  const hasFilter = Boolean(q || marketId);
  const selectedMarket = markets.data?.items.find((m) => m.id === marketId);

  function resetFilter() {
    setTyped('');
    setQ('');
    setMarketId('');
  }

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const next = await api.request('searchStores', { query: { ...(q ? { q } : {}), ...(marketId ? { marketId } : {}), cursor } });
      setMore((prev) => [...prev, ...next.items]);
      setCursor(next.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl p-5 shadow-card sm:p-6">
        <form onSubmit={submit} role="search" aria-label="Cari lapak" className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="min-w-0 md:col-span-6">
            <TextField
              subtle
              label="Nama lapak, pasar, atau barang"
              placeholder="Contoh: sayur Bu Siti"
              value={typed}
              maxLength={60}
              autoComplete="off"
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          <div className="min-w-0 md:col-span-4">
            <SearchDropdown
              label="Pasar"
              value={marketId}
              placeholder="Semua pasar"
              searchPlaceholder="Cari nama pasar atau kota…"
              onChange={setMarketId}
              options={[
                { value: '', label: 'Semua pasar' },
                ...(markets.data?.items ?? []).map((m) => ({ value: m.id, label: `${m.name}, ${m.city}` })),
              ]}
            />
          </div>
          <div className="md:col-span-2">
            <Button type="submit" size="lg" className="w-full gap-1.5">
              <Search aria-hidden className="size-4" />
              Cari
            </Button>
          </div>
        </form>
      </Card>

      {found.data && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground sm:text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <p>
              Menampilkan <strong className="tabular-nums text-foreground">{items.length}</strong> lapak
              {q ? <> untuk <strong className="text-foreground">&ldquo;{q}&rdquo;</strong></> : null}
              {selectedMarket ? <> di <strong className="text-foreground">{selectedMarket.name}</strong></> : null}
            </p>
            {hasFilter && (
              <Button
                type="button"
                variant="ghost"
                onClick={resetFilter}
                className="gap-1.5 text-xs font-bold text-primary-strong hover:bg-surface"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset filter
              </Button>
            )}
          </div>

          {items.length > 0 && (
            <div
              role="tablist"
              aria-label="Mode tampilan lapak"
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-card p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={cn(
                  'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors',
                  viewMode === 'list'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-surface hover:text-foreground',
                )}
              >
                <LayoutGrid className="size-3.5" aria-hidden="true" />
                Daftar
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'map'}
                onClick={() => {
                  setViewMode('map');
                  if (!selectedSlug) {
                    const firstPin = items.find((i) => i.latitude !== null && i.longitude !== null);
                    if (firstPin) setSelectedSlug(firstPin.slug);
                  }
                }}
                className={cn(
                  'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors',
                  viewMode === 'map'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-surface hover:text-foreground',
                )}
              >
                <MapIcon className="size-3.5" aria-hidden="true" />
                Peta
              </button>
            </div>
          )}
        </div>
      )}

      {found.error ? <ErrorBlock error={found.error} onRetry={found.reload} retrying={found.loading} />
        : !found.data ? <StatusBlock kind="loading" title="Mencari lapak…" />
          : items.length === 0 ? (
            <Card className="rounded-2xl p-6 text-center shadow-card">
              <p className="font-bold">Lapak tidak ditemukan</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Coba kata yang lebih pendek, nama pasarnya, atau pilih &quot;Semua pasar&quot;. Lapak juga bisa dibuka lewat link yang dibagikan pedagangnya.
              </p>
              {hasFilter && (
                <div className="mt-4 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetFilter}
                    className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    Tampilkan semua lapak
                  </Button>
                </div>
              )}
            </Card>
          ) : viewMode === 'map' ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="order-1 lg:order-2 lg:col-span-7">
                <StoresMap
                  items={items}
                  selectedSlug={selectedSlug}
                  onSelect={setSelectedSlug}
                />
              </div>
              <ul
                aria-label="Hasil pencarian lapak"
                className="order-2 space-y-3 lg:order-1 lg:col-span-5 lg:max-h-[560px] lg:overflow-y-auto lg:pr-1"
              >
                {items.map((item) => (
                  <li key={item.slug}>
                    <StoreCard
                      item={item}
                      mapMode
                      selected={selectedSlug === item.slug}
                      onFocusPin={() => setSelectedSlug(item.slug)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ul aria-label="Hasil pencarian lapak" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => <li key={item.slug}><StoreCard item={item} /></li>)}
            </ul>
          )}
      {cursor && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            loading={loadingMore}
            onClick={() => void loadMore()}
            className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
          >
            Tampilkan lainnya
          </Button>
        </div>
      )}
    </div>
  );
}

function StoreCard({
  item,
  mapMode = false,
  selected = false,
  onFocusPin,
}: {
  item: Item;
  mapMode?: boolean;
  selected?: boolean;
  onFocusPin?: () => void;
}) {
  const locationText = [item.marketName, item.city && item.marketName ? item.city : null, item.stall ? `Los ${item.stall}` : null]
    .filter(Boolean)
    .join(' · ');
  const hasCoords = item.latitude !== null && item.longitude !== null;

  const content = (
    <>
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
            {item.categories.length > 4 && (
              <Badge tone="outline">+{item.categories.length - 4}</Badge>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs">
        <span className="text-muted-foreground">
          {mapMode && !hasCoords
            ? 'Belum ada titik peta'
            : item.isAcceptingOrders
              ? 'Menerima pesanan online'
              : 'Tidak menerima pesanan online'}
        </span>
        {mapMode ? (
          <Link
            href={`/${item.slug}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 font-bold text-primary-strong underline-offset-4 hover:underline"
          >
            Kunjungi
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 font-bold text-primary-strong transition-transform group-hover:translate-x-0.5">
            Kunjungi
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </span>
        )}
      </div>
    </>
  );

  if (mapMode) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onFocusPin?.()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onFocusPin?.();
          }
        }}
        className={cn(
          'flex h-full cursor-pointer flex-col justify-between gap-4 rounded-2xl border bg-card p-4 shadow-card transition-all hover:border-primary/40 hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          selected && 'border-primary ring-1 ring-primary/25',
        )}
      >
        {content}
      </div>
    );
  }

  return (
    <Link
      href={`/${item.slug}`}
      className="group flex h-full flex-col justify-between gap-4 rounded-2xl border bg-card p-5 shadow-card transition-all hover:border-primary/40 hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {content}
    </Link>
  );
}

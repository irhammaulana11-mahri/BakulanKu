import { Map as MapIcon, RotateCcw } from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusBlock } from '@/components/ui/status-block';
import type { ResponseOf } from '@/lib/api';
import type { useLoad } from '@/lib/use-load';
import type { Item } from './search-stores-shared';
import { StoreListCard } from './store-list-card';
import { StoresListSearch } from './stores-list-search';

/** The plain list mode of Cari Lapak: search field, results grid and "load more". */
export function StoresListView({
  found, items, markets, typed, marketId, hasFilter, slider, hasMore, loadingMore,
  onTyped, onClear, onMarket, onSubmit, onResetFilter, onLoadMore, onShowMap,
}: {
  found: ReturnType<typeof useLoad<ResponseOf<'searchStores'>>>;
  items: Item[];
  markets: ResponseOf<'listMarkets'>['items'];
  typed: string;
  marketId: string;
  hasFilter: boolean;
  slider: ReactNode;
  hasMore: boolean;
  loadingMore: boolean;
  onTyped: (value: string) => void;
  onClear: () => void;
  onMarket: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onResetFilter: () => void;
  onLoadMore: () => void;
  onShowMap: () => void;
}) {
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
          onClick={onShowMap}
          className="gap-2"
        >
          <MapIcon aria-hidden className="size-4" />
          Lihat Peta
        </Button>
      </div>

      <StoresListSearch
        typed={typed}
        marketId={marketId}
        markets={markets}
        onTyped={onTyped}
        onClear={onClear}
        onMarket={onMarket}
        onSubmit={onSubmit}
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
                  <Button type="button" variant="outline" onClick={onResetFilter} className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface">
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

      {hasMore && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" loading={loadingMore} onClick={onLoadMore} className="border border-border bg-card text-foreground hover:bg-surface">
            Tampilkan lainnya
          </Button>
        </div>
      )}
    </main>
  );
}

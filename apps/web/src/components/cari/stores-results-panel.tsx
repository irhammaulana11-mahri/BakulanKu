'use client';

import { ArrowRight, X } from 'lucide-react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import type { useLoad } from '@/lib/use-load';
import { storeLocationText, type Item, type Result } from './search-stores-shared';

/** The stores found, as a floating panel on the map: pick one to see it, pick it again to open it. */
export function StoresResultsPanel({ found, items, hasMore, loadingMore, onClose, onSelect, onLoadMore }: {
  found: ReturnType<typeof useLoad<Result>>;
  items: readonly Item[];
  hasMore: boolean;
  loadingMore: boolean;
  onClose: () => void;
  onSelect: (item: Item) => void;
  onLoadMore: () => void;
}) {
  return (
    <div className="pointer-events-auto absolute inset-x-3 bottom-3 z-[415] flex max-h-[52vh] flex-col overflow-hidden rounded-2xl border border-border bg-card/95 shadow-xl backdrop-blur-md sm:top-20 sm:left-4 sm:right-auto sm:bottom-auto sm:max-h-[calc(100dvh-11rem)] sm:w-[390px]">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <p className="text-xs font-semibold text-muted-foreground">
          {found.loading ? 'Mencari lapak…' : `${items.length} lapak ditemukan`}
        </p>
        <button
          type="button"
          aria-label="Tutup daftar hasil"
          onClick={onClose}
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
              const locationText = storeLocationText(item);
              const hasCoords = item.latitude !== null && item.longitude !== null;
              return (
                <li key={item.slug}>
                  <button
                    type="button"
                    onClick={() => onSelect(item)}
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
        {hasMore && (
          <div className="mt-3 flex justify-center">
            <Button type="button" variant="outline" loading={loadingMore} onClick={() => onLoadMore()} className="w-full border border-border bg-card text-foreground hover:bg-surface">
              Muat lebih banyak
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

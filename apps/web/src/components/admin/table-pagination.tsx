'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';

export const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

export function useClientPagination<T>(items: T[], defaultPageSize = 10) {
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const pageItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, safePage, pageSize]);

  const startIndex = items.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIndex = Math.min(safePage * pageSize, items.length);

  return {
    page: safePage,
    pageSize,
    totalPages,
    totalItems: items.length,
    startIndex,
    endIndex,
    pageItems,
    setPage,
    setPageSize: (next: number) => {
      setPageSize(next);
      setPage(1);
    },
  };
}

/**
 * Reusable Volt-style table pagination & rows-per-page filter bar.
 * Set `embedded` to true when rendered directly inside a table card footer.
 */
export function TablePagination({
  page,
  pageSize,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  onPageChange,
  onPageSizeChange,
  hasMoreServer,
  loadingMore,
  onLoadMoreServer,
  embedded = false,
}: {
  page: number;
  pageSize: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  hasMoreServer?: boolean;
  loadingMore?: boolean;
  onLoadMoreServer?: () => void;
  embedded?: boolean;
}) {
  if (totalItems === 0 && !hasMoreServer) return null;

  return (
    <div
      className={
        embedded
          ? 'flex flex-wrap items-center justify-between gap-3 border-t bg-surface/60 px-4 py-3'
          : 'flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 shadow-card'
      }
    >
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground sm:text-sm">
        <span className="tabular-nums">
          Menampilkan <strong className="text-foreground">{startIndex}–{endIndex}</strong> dari{' '}
          <strong className="text-foreground">{totalItems}</strong> data
        </span>
        <label className="inline-flex items-center gap-2">
          <span>Baris:</span>
          <select
            aria-label="Jumlah data per halaman"
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            className="min-h-12 cursor-pointer rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 sm:text-sm"
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {hasMoreServer && onLoadMoreServer && (
          <Button
            type="button"
            variant="ghost"
            loading={loadingMore}
            onClick={onLoadMoreServer}
            className="min-h-12 border border-border bg-card px-3 text-xs text-foreground hover:bg-surface sm:text-sm"
          >
            Muat lagi dari server
          </Button>
        )}
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Halaman sebelumnya"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="size-12 text-foreground hover:bg-surface"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Button>
          <span className="min-w-14 text-center text-xs font-bold tabular-nums sm:text-sm">
            {page} / {totalPages}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Halaman berikutnya"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="size-12 text-foreground hover:bg-surface"
          >
            <ChevronRight aria-hidden className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

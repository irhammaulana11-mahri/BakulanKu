'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { controlClass, PAGE_SIZE_OPTIONS, type HistoryPageSize } from './pos-history-shared';

/** Which sales are on screen, how many per page, and the previous and next buttons. */
export function PosHistoryPagination({ startIndex, perPage, totalItems, pageSize, currentPage, totalPages, onPageSize, onPrevious, onNext }: {
  startIndex: number;
  perPage: number;
  totalItems: number;
  pageSize: HistoryPageSize;
  currentPage: number;
  totalPages: number;
  onPageSize: (size: HistoryPageSize) => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <nav aria-label="Halaman histori transaksi" className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-xs tabular-nums text-muted-foreground">
        Menampilkan {startIndex + 1}–{Math.min(startIndex + perPage, totalItems)} dari {totalItems} transaksi
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="pos-history-per-page" className="sr-only">Jumlah transaksi per halaman</label>
        <select
          id="pos-history-per-page"
          value={String(pageSize)}
          onChange={(event) => {
            const value = event.target.value;
            onPageSize(value === 'semua' ? 'semua' : (Number(value) as HistoryPageSize));
          }}
          className={cn(controlClass, 'w-auto')}
        >
          {PAGE_SIZE_OPTIONS.map((option) => (
            <option key={String(option.value)} value={String(option.value)}>{option.label}</option>
          ))}
        </select>
        {totalPages > 1 && (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={currentPage <= 1}
              onClick={onPrevious}
              aria-label="Halaman sebelumnya"
              className="border border-border bg-card px-3 text-foreground hover:bg-surface"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <span className="text-xs font-bold tabular-nums text-muted-foreground">
              {currentPage} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={currentPage >= totalPages}
              onClick={onNext}
              aria-label="Halaman berikutnya"
              className="border border-border bg-card px-3 text-foreground hover:bg-surface"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </>
        )}
      </div>
    </nav>
  );
}

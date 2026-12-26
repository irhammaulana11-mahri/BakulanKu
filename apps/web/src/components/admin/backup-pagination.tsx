'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

export function BackupPagination({ total, page, pageSize, totalPages, onPageChange, onPageSizeChange }: {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(total, page * pageSize);

  return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-surface/40 px-4 py-3 text-xs text-muted-foreground sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <span>Tampilkan</span>
            <select
              aria-label="Jumlah baris per halaman"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="min-h-12 min-w-12 rounded-lg border border-border bg-card px-2 font-bold text-foreground"
            >
              {PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <span>baris · Menampilkan {startRow}–{endRow} dari {total} backup</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Halaman pertama"
              disabled={page <= 1}
              onClick={() => onPageChange(1)}
              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronsLeft aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Halaman sebelumnya"
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft aria-hidden className="size-4" />
            </button>
            <span className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg bg-primary px-3 font-extrabold tabular-nums text-primary-foreground">
              {page}
            </span>
            <button
              type="button"
              aria-label="Halaman berikutnya"
              disabled={page >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Halaman terakhir"
              disabled={page >= totalPages}
              onClick={() => onPageChange(totalPages)}
              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronsRight aria-hidden className="size-4" />
            </button>
          </div>
        </div>
  );
}

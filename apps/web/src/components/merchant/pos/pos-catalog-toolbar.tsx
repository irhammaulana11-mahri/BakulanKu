'use client';

import { LayoutGrid, List, Search, X } from 'lucide-react';
import type { CategoryFilter } from '@/lib/products/list';
import { cn } from '@/lib/utils';
import { useSay } from '../merchant-store';
import { BarcodeScanner } from './barcode-scanner';

export type PageSize = 12 | 24 | 48 | 'semua';
export type ViewMode = 'grid' | 'list';
const PAGE_SIZE_OPTIONS: { value: PageSize; label: string }[] = [
  { value: 12, label: '12' },
  { value: 24, label: '24' },
  { value: 48, label: '48' },
  { value: 'semua', label: 'Semua' },
];

/** Search, barcode scan, category filter, view mode and page size of the Kasir catalogue. The parent owns the state. */
export function PosCatalogToolbar({
  q, scanNote, filters, categoryId, totalItems, startIndex, perPage, viewMode, pageSize,
  onSearchChange, onScan, onCategoryChange, onViewModeChange, onPageSizeChange,
}: {
  q: string;
  scanNote: string | null;
  filters: { value: CategoryFilter; label: string }[];
  categoryId: CategoryFilter;
  totalItems: number;
  startIndex: number;
  perPage: number;
  viewMode: ViewMode;
  pageSize: PageSize;
  onSearchChange: (value: string) => void;
  onScan: (code: string) => void;
  onCategoryChange: (value: CategoryFilter) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onPageSizeChange: (size: PageSize) => void;
}) {
  const say = useSay();
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-card">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="pos-product-search" className="sr-only">{say('Cari barang atau scan barcode')}</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="pos-product-search"
            type="search"
            autoComplete="off"
            value={q}
            title={say("Cari barang atau scan barcode")}
            onChange={(event) => onSearchChange(event.target.value)}
            // A barcode scanner types the code and presses Enter.
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (/^\d{4,}$/.test(q.trim())) onScan(q); } }}
            placeholder={say("Cari barang / barcode…")}
            className={cn(
              'h-12 w-full rounded-xl border border-border bg-surface/70 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none',
              q ? 'pr-12' : 'pr-4',
            )}
          />
          {q && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <div className="shrink-0">
          <BarcodeScanner onScan={onScan} />
        </div>
      </div>
      {scanNote && <p role="status" className="mt-2 text-sm font-semibold text-primary-strong">{scanNote}</p>}

      {filters.length > 2 && (
        <div className="mt-3 flex gap-2 overflow-x-auto border-t pt-3 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label={say("Kategori barang")}>
          {filters.map((filter) => {
            const selected = categoryId === filter.value;
            return (
              <button
                key={filter.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onCategoryChange(filter.value)}
                className={cn(
                  'inline-flex min-h-12 shrink-0 cursor-pointer items-center rounded-xl border px-4 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  selected
                    ? 'border-foreground bg-foreground text-background shadow-xs'
                    : 'border-border bg-card text-foreground hover:bg-surface',
                )}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {totalItems === 0
            ? say('0 barang')
            : say(`Menampilkan ${startIndex + 1}–${Math.min(startIndex + perPage, totalItems)} dari ${totalItems} barang`)}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-surface/60 p-0.5" role="radiogroup" aria-label={say("Tampilan daftar barang")}>
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'grid'}
              onClick={() => onViewModeChange('grid')}
              className={cn(
                'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors',
                viewMode === 'grid' ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <LayoutGrid className="size-3.5" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Grid</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'list'}
              onClick={() => onViewModeChange('list')}
              className={cn(
                'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors',
                viewMode === 'list' ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <List className="size-3.5" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Daftar</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold">Tampilkan:</span>
            <div className="inline-flex rounded-xl border border-border bg-surface/60 p-0.5" role="radiogroup" aria-label={say("Jumlah barang per halaman")}>
              {PAGE_SIZE_OPTIONS.map((option) => {
                const active = pageSize === option.value;
                return (
                  <button
                    key={String(option.value)}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onPageSizeChange(option.value)}
                    className={cn(
                      'min-h-12 min-w-12 cursor-pointer rounded-lg px-2.5 text-xs font-bold transition-colors',
                      active ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

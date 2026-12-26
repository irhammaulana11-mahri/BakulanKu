'use client';

import { Search, X } from 'lucide-react';
import type { Category, CategoryFilter, TypeFilter } from '@/lib/products/list';
import { cn } from '@/lib/utils';
import { useSay } from '../merchant-store';

/** Search box, underline category rail, and (for stores with raw materials or recipes) the type filter. Each change resets the page. */
export function ProductListFilters({ q, onQChange, categoryId, onCategoryChange, typeFilter, onTypeChange, usedCategories, hasUncategorized, showTypeFilter }: {
  q: string;
  onQChange: (q: string) => void;
  categoryId: CategoryFilter;
  onCategoryChange: (categoryId: CategoryFilter) => void;
  typeFilter: TypeFilter;
  onTypeChange: (type: TypeFilter) => void;
  usedCategories: Category[];
  hasUncategorized: boolean;
  showTypeFilter: boolean;
}) {
  const say = useSay();
  const categoryTabs: { value: CategoryFilter; label: string }[] = [
    { value: 'semua', label: 'Semua' },
    ...usedCategories.map((c) => ({ value: c.id as CategoryFilter, label: c.name })),
    ...(hasUncategorized ? [{ value: 'tanpa' as CategoryFilter, label: 'Tanpa kategori' }] : []),
  ];

  return (
    <div className="rounded-2xl border bg-card shadow-card">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <label htmlFor="product-search" className="sr-only">{say('Cari barang')}</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="product-search"
            type="search"
            autoComplete="off"
            title={say("Cari barang atau kategori")}
            value={q}
            onChange={(event) => onQChange(event.target.value)}
            placeholder={say("Cari barang atau kategori…")}
            className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          {q && (
            <button
              type="button"
              onClick={() => onQChange('')}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="w-full sm:w-auto sm:min-w-48">
            <label htmlFor="product-category-filter" className="sr-only">{say('Filter kategori barang')}</label>
            <select
              id="product-category-filter"
              title={say("Filter berdasarkan kategori barang")}
              value={categoryId}
              onChange={(event) => onCategoryChange(event.target.value as CategoryFilter)}
              className="h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none"
            >
              <option value="semua">Semua kategori</option>
              {usedCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              {hasUncategorized && <option value="tanpa">Tanpa kategori</option>}
            </select>
          </div>

          {showTypeFilter && (
            <div className="w-full sm:w-auto sm:min-w-44">
              <label htmlFor="product-type-filter" className="sr-only">{say('Filter jenis barang')}</label>
              <select
                id="product-type-filter"
                title={say("Tampilkan barang dijual atau bahan baku")}
                value={typeFilter}
                onChange={(event) => onTypeChange(event.target.value as TypeFilter)}
                className="h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                <option value="semua">Semua jenis</option>
                <option value="dijual">Produk dijual</option>
                <option value="bahan">Bahan baku</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {categoryTabs.length > 2 && (
        <div
          className="hidden gap-1 overflow-x-auto border-t border-border px-4 sm:flex [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="radiogroup"
          aria-label={say('Kategori barang')}
        >
          {categoryTabs.map((tab) => {
            const active = categoryId === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onCategoryChange(tab.value)}
                className={cn(
                  'min-h-12 shrink-0 cursor-pointer border-b-2 px-3.5 text-xs font-bold whitespace-nowrap transition-colors sm:text-sm',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  active
                    ? 'border-primary text-primary-strong'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

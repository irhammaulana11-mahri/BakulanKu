'use client';

import { Clock, LayoutGrid, List, RotateCcw, Search, X } from 'lucide-react';
import type { FormEvent } from 'react';
import type { ResponseOf } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Floating over the map: the search pill and the chips for market, open now, the list and the list view. */
export function StoresMapBar({
  typed, marketId, markets, openOnly, listOpen, itemCount, hasFilter,
  onTyped, onClear, onMarket, onSubmit, onToggleOpenOnly, onToggleList, onListMode, onReset,
}: {
  typed: string;
  marketId: string;
  markets: ResponseOf<'listMarkets'>['items'];
  openOnly: boolean;
  listOpen: boolean;
  itemCount: number;
  hasFilter: boolean;
  onTyped: (value: string) => void;
  onClear: () => void;
  onMarket: (marketId: string) => void;
  onSubmit: (event: FormEvent) => void;
  onToggleOpenOnly: () => void;
  onToggleList: () => void;
  onListMode: () => void;
  onReset: () => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-[410] flex flex-col gap-2.5 sm:inset-x-4 sm:top-4 lg:flex-row lg:items-center">
      <form
        onSubmit={onSubmit}
        role="search"
        aria-label="Cari lapak di peta"
        className="pointer-events-auto flex h-12 w-full items-center gap-1.5 rounded-full border border-border bg-card/95 pr-1.5 pl-4 shadow-md backdrop-blur-md lg:w-[390px] lg:shrink-0"
      >
        <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={typed}
          maxLength={60}
          autoComplete="off"
          placeholder="Cari lapak, lokasi, atau barang/layanan…"
          onChange={(e) => onTyped(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        {typed && (
          <button
            type="button"
            onClick={onClear}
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
          onChange={(e) => onMarket(e.target.value)}
          className="h-10 max-w-[132px] shrink-0 cursor-pointer truncate rounded-full border border-border bg-card/95 px-3 text-xs font-bold text-foreground shadow-md backdrop-blur-md focus:border-primary focus:outline-none sm:max-w-none sm:px-3.5"
        >
          <option value="">Semua lokasi</option>
          {markets.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>

        <button
          type="button"
          onClick={onToggleOpenOnly}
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
          onClick={onToggleList}
          aria-expanded={listOpen}
          className={cn(
            'inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold shadow-md backdrop-blur-md transition-colors',
            listOpen
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card/95 text-foreground hover:bg-surface',
          )}
        >
          <List aria-hidden className="size-3.5" />
          <span>{itemCount} lapak</span>
        </button>

        <button
          type="button"
          onClick={onListMode}
          className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card/95 px-3.5 text-xs font-bold text-foreground shadow-md backdrop-blur-md transition-colors hover:bg-surface"
        >
          <LayoutGrid aria-hidden className="size-3.5" />
          <span>Mode Daftar</span>
        </button>

        {hasFilter && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-card/95 px-3 text-xs font-bold text-primary-strong shadow-md backdrop-blur-md hover:bg-surface"
          >
            <RotateCcw aria-hidden className="size-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
}

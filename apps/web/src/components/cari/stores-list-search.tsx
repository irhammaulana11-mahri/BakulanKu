'use client';

import { Search, X } from 'lucide-react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { ResponseOf } from '@/lib/api';

/** The search box and the market choice of the list view. */
export function StoresListSearch({ typed, marketId, markets, onTyped, onClear, onMarket, onSubmit }: {
  typed: string;
  marketId: string;
  markets: ResponseOf<'listMarkets'>['items'];
  onTyped: (value: string) => void;
  onClear: () => void;
  onMarket: (marketId: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <Card className="rounded-2xl p-4 shadow-card">
      <form onSubmit={onSubmit} role="search" aria-label="Cari lapak" className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={typed}
            maxLength={60}
            placeholder="Cari nama lapak, lokasi, atau barang/layanan…"
            onChange={(e) => onTyped(e.target.value)}
            className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          {typed && (
            <button
              type="button"
              onClick={onClear}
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
          onChange={(e) => onMarket(e.target.value)}
          className="h-12 cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none sm:w-56"
        >
          <option value="">Semua lokasi</option>
          {markets.map((m) => (
            <option key={m.id} value={m.id}>{m.name}, {m.city}</option>
          ))}
        </select>
        <Button type="submit" className="gap-2">
          <Search aria-hidden className="size-4" />
          Cari
        </Button>
      </form>
    </Card>
  );
}

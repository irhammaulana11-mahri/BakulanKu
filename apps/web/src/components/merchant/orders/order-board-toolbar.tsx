'use client';

import { Search, X } from 'lucide-react';
import { AdminTabs, type AdminTabItem } from '@/components/admin/tabs';
import { Button } from '@/components/ui/button';
import type { ViewId } from './order-board-shared';

/** Search, the month of finished orders, and the status tabs above the list. */
export function OrderBoardToolbar({ search, monthFilter, tab, items, onSearch, onMonth, onTab }: {
  search: string;
  monthFilter: string;
  tab: ViewId;
  items: AdminTabItem<ViewId>[];
  onSearch: (value: string) => void;
  onMonth: (value: string) => void;
  onTab: (tab: ViewId) => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:min-w-0 lg:flex-1">
        <div className="relative w-full sm:max-w-sm">
          <label htmlFor="order-search" className="sr-only">Cari pesanan</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="order-search"
            type="search"
            autoComplete="off"
            placeholder="Cari nama, HP, kode"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearch('')}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>

        {tab === 'selesai' && (
          <div className="flex items-center gap-2 sm:w-auto">
            <label htmlFor="order-month" className="sr-only">Bulan dan tahun</label>
            <input
              id="order-month"
              type="month"
              value={monthFilter}
              onChange={(e) => onMonth(e.target.value)}
              className="h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none sm:w-auto"
            />
            {monthFilter && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => onMonth('')}
                className="border border-border bg-card text-xs text-foreground hover:bg-surface sm:text-sm"
              >
                Semua
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="max-w-full overflow-x-auto pb-1 lg:shrink-0 lg:pb-0">
        <AdminTabs
          ariaLabel="Status pesanan"
          value={tab}
          onChange={onTab}
          items={items}
        />
      </div>
    </div>
  );
}

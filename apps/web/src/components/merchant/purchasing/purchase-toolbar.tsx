import type { StatusFilter } from './purchase-status-filter';
import { Search, X } from 'lucide-react';
import { AdminTabs } from '@/components/admin/tabs';

/** Search by supplier or date, and the status tabs. */
export function PurchaseToolbar({ search, onSearchChange, statusFilter, onStatusChange, total, activeCount }: {
  search: string; onSearchChange: (value: string) => void; statusFilter: StatusFilter; onStatusChange: (filter: StatusFilter) => void; total: number; activeCount: number;
}) {
  return (
    <div className="flex flex-col gap-3 border-b bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative w-full sm:max-w-sm">
        <label htmlFor="purchase-search" className="sr-only">Cari kulakan</label>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          id="purchase-search"
          type="search"
          autoComplete="off"
          title="Cari nama supplier atau tanggal kulakan"
          placeholder="Cari nama supplier atau tanggal…"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Hapus pencarian"
            className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>
      <div className="max-w-full overflow-x-auto pb-1 sm:shrink-0 sm:pb-0">
        <AdminTabs<'semua' | 'aktif' | 'batal'>
          ariaLabel="Filter status kulakan"
          value={statusFilter}
          onChange={onStatusChange}
          items={[
            { id: 'semua', label: 'Semua', badge: total },
            { id: 'aktif', label: 'Tercatat', badge: activeCount },
            { id: 'batal', label: 'Dibatalkan', badge: total - activeCount },
          ]}
        />
      </div>
    </div>
  );
}

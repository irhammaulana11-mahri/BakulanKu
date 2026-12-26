import { Search, X } from 'lucide-react';
import { AdminTabs } from '@/components/admin/tabs';
import { GOODS_LABELS } from '@/lib/goods';
import { STATUS_LABELS } from './labels';
import { type Status, type SummaryData, FILTERS } from './registration-queue-shared';

/** Search, the goods category and the status tabs above the queue. */
export function RegistrationFilters({ search, onSearchChange, goodsFilter, onGoodsChange, status, onStatusChange, stats }: {
  search: string; onSearchChange: (value: string) => void; goodsFilter: string; onGoodsChange: (value: string) => void;
  status: Status; onStatusChange: (next: Status) => void; stats: SummaryData['registrations'] | undefined;
}) {
  const filterBadge = (filter: Status): number | undefined => {
    if (!stats) return undefined;
    if (filter === 'menunggu_verifikasi') return stats.waiting;
    if (filter === 'menunggu_otp') return stats.waitingForCode;
    return undefined;
  };

  return (
    <div className="flex flex-col gap-3 border-b bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:min-w-0 lg:flex-1">
        <div className="relative w-full sm:max-w-sm">
          <label htmlFor="registration-search" className="sr-only">Cari pendaftaran</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="registration-search"
            type="search"
            autoComplete="off"
            placeholder="Cari toko, pendaftar, lokasi…"
            title="Cari pendaftaran berdasarkan nama toko, nama pendaftar, lokasi, atau patokan lapak"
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

        <div className="sm:w-48">
          <label htmlFor="registration-goods-filter" className="sr-only">Kategori dagangan</label>
          <select
            id="registration-goods-filter"
            title="Saring pendaftaran berdasarkan kategori dagangan"
            value={goodsFilter}
            onChange={(event) => onGoodsChange(event.target.value)}
            className="h-12 w-full cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
          >
            <option value="semua">Semua dagangan</option>
            {Object.entries(GOODS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto pb-1 lg:pb-0">
        <AdminTabs
          ariaLabel="Saring menurut status"
          value={status}
          onChange={onStatusChange}
          items={FILTERS.map((filter) => ({
            id: filter,
            label: STATUS_LABELS[filter],
            badge: filterBadge(filter),
          }))}
        />
      </div>
    </div>
  );
}

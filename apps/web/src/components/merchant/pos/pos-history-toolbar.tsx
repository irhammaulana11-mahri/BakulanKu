'use client';

import { Search, X } from 'lucide-react';
import { AdminTabs, type AdminTabItem } from '@/components/admin/tabs';
import { DateStepperFilter } from '@/components/merchant/date-stepper';
import { todayIsoDate } from '@/lib/merchant/cash';
import { cn } from '@/lib/utils';
import { controlClass, type HistoryFilter } from './pos-history-shared';

/** Search, the day, and the status tabs above the list. */
export function PosHistoryToolbar({ q, dateValue, statusFilter, statusTabs, onQChange, onDateChange, onFilter }: {
  q: string;
  /** The day shown by the stepper. */
  dateValue: string;
  statusFilter: HistoryFilter;
  statusTabs: AdminTabItem<HistoryFilter>[];
  onQChange: (value: string) => void;
  onDateChange: (date: string) => void;
  onFilter: (filter: HistoryFilter) => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:min-w-0 lg:flex-1">
        <div className="relative w-full sm:max-w-sm">
          <label htmlFor="pos-history-search" className="sr-only">Cari transaksi</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="pos-history-search"
            type="search"
            value={q}
            title="Cari transaksi (#struk atau nama barang)"
            onChange={(event) => onQChange(event.target.value)}
            placeholder="Cari #struk atau barang…"
            className={cn(controlClass, 'pr-12 pl-10')}
          />
          {q && (
            <button
              type="button"
              onClick={() => onQChange('')}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <DateStepperFilter
          value={dateValue}
          onChange={onDateChange}
          today={todayIsoDate()}
        />
      </div>

      <div className="max-w-full overflow-x-auto pb-1 lg:shrink-0 lg:pb-0">
        <AdminTabs
          ariaLabel="Filter status transaksi"
          value={statusFilter}
          onChange={onFilter}
          items={statusTabs}
        />
      </div>
    </div>
  );
}

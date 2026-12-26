'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { Search, X } from 'lucide-react';
import { AdminTabs, type AdminTabItem } from '@/components/admin/tabs';
import { type Filter } from './plan-request-shared';

export function PlanRequestToolbar({ q, onSearch, planFilter, onPlanFilter, filter, onFilter, tabs }: {
  q: string;
  onSearch: (value: string) => void;
  planFilter: string;
  onPlanFilter: (value: string) => void;
  filter: Filter;
  onFilter: (value: Filter) => void;
  tabs: AdminTabItem<Filter>[];
}) {
  return (
  <div className="flex flex-col gap-3 border-b bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:min-w-0 lg:flex-1">
      <div className="relative w-full sm:max-w-sm">
        <label htmlFor="plan-request-search" className="sr-only">Cari permohonan</label>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          id="plan-request-search"
          type="search"
          autoComplete="off"
          placeholder="Cari nama toko atau paket…"
          title="Cari permohonan berdasarkan nama toko atau nama paket"
          value={q}
          onChange={(event) => onSearch(event.target.value)}
          className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />
        {q && (
          <button
            type="button"
            onClick={() => onSearch('')}
            aria-label="Hapus pencarian"
            className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>

      <div className="sm:w-44">
        <label htmlFor="plan-request-filter" className="sr-only">Paket</label>
        <select
          id="plan-request-filter"
          title="Saring permohonan berdasarkan paket"
          value={planFilter}
          onChange={(event) => onPlanFilter(event.target.value)}
          className="h-12 w-full cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
        >
          <option value="semua">Semua paket</option>
          <option value="pedagang">{PLAN_LABELS.pedagang}</option>
          <option value="juragan">{PLAN_LABELS.juragan}</option>
        </select>
      </div>
    </div>

    <div className="overflow-x-auto pb-1 lg:pb-0">
      <AdminTabs
        ariaLabel="Status permohonan"
        value={filter}
        onChange={onFilter}
        items={tabs}
      />
    </div>
  </div>
  );
}

'use client';

import { ClipboardCheck } from 'lucide-react';
import { AdminTabs } from '@/components/admin/tabs';
import { Badge } from '@/components/ui/badge';
import { formatCashDate } from '@/lib/merchant/cash';
import type { StockTake } from '@/lib/merchant/stock-take';
import type { CountFilter } from './stock-take-shared';

/** How far the count has come, as words and a bar, with the tabs that filter the lines. */
export function StockTakeProgress({ take, progressPct, filter, counts, onFilter }: {
  take: StockTake;
  progressPct: number;
  filter: CountFilter;
  counts: Record<CountFilter, number>;
  onFilter: (filter: CountFilter) => void;
}) {
  return (
    <section aria-labelledby="sesi-opname-aktif" className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <ClipboardCheck aria-hidden className="size-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="sesi-opname-aktif" className="text-base font-extrabold">
                Sesi Opname · {formatCashDate(take.date)}
              </h2>
              <Badge tone="warning">Berjalan</Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {take.countedCount} dari {take.lineCount} barang sudah dihitung ({progressPct}%). Kosongkan bila stok sesuai catatan.
            </p>
          </div>
        </div>

        <AdminTabs<CountFilter>
          ariaLabel="Filter status hitung barang"
          value={filter}
          onChange={onFilter}
          items={[
            { id: 'semua', label: 'Semua', badge: counts.semua },
            { id: 'belum', label: 'Belum dihitung', badge: counts.belum },
            { id: 'sudah', label: 'Sudah dihitung', badge: counts.sudah },
            { id: 'selisih', label: 'Ada selisih', badge: counts.selisih },
          ]}
        />
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-surface" aria-hidden>
        <div
          className="h-full rounded-full bg-primary transition-all duration-300"
          style={{ width: `${Math.max(progressPct > 0 ? 4 : 0, progressPct)}%` }}
        />
      </div>
    </section>
  );
}

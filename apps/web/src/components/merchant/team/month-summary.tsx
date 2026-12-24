'use client';

import { ATTENDANCE_STATUSES, formatRupiah } from '@bakulanku/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { monthLabel, shiftMonth, STATUS_LABEL } from '@/lib/team';
import { useLoad } from '@/lib/use-load';

const deviceMonth = () => new Date().toISOString().slice(0, 7);

/** Per worker, how many days of each status in one month. */
export function MonthSummary() {
  const { store } = useMerchantStore();
  const [month, setMonth] = useState(deviceMonth);
  const load = useLoad((signal) => api.request('getTeamRecap', { params: { storeId: store.storeId }, query: { month }, signal }), `${store.storeId}:${month}`);
  const step = 'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface/60 hover:bg-card focus-visible:outline-2 focus-visible:outline-ring';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Bulan sebelumnya" className={step} onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft aria-hidden className="size-4" /></button>
        <p className="text-base font-extrabold">{monthLabel(month)}</p>
        <button type="button" aria-label="Bulan berikutnya" className={step} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight aria-hidden className="size-4" /></button>
      </div>
      {load.error ? <ErrorBlock error={load.error} onRetry={load.reload} retrying={load.loading} /> : null}
      {!load.error && !load.data ? <p className="text-sm text-muted-foreground" role="status">Memuat rekap…</p> : null}
      {load.data && load.data.workers.length === 0 ? <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Belum ada pekerja.</p> : null}
      {load.data?.workers.map((worker) => (
        <section key={worker.workerId} aria-label={`Rekap ${worker.name}`} className="flex flex-col gap-2 rounded-2xl border bg-card p-4 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-base font-extrabold">{worker.name}</h3>
            {!worker.active ? <Badge tone="outline">Tidak aktif</Badge> : <span className="shrink-0 text-xs font-semibold text-muted-foreground">{worker.task}</span>}
          </div>
          <ul className="grid grid-cols-3 gap-x-3 gap-y-1 text-sm">
            {ATTENDANCE_STATUSES.map((status) => (
              <li key={status} className="tabular-nums">{STATUS_LABEL[status]} {worker.counts[status]}</li>
            ))}
          </ul>
          <ul className="flex flex-col gap-0.5 border-t pt-2 text-sm tabular-nums">
            <li>Gaji dibayar {formatRupiah(worker.paid)}</li>
            <li>Kasbon diberikan {formatRupiah(worker.advancesGiven)}</li>
            <li>Sisa kasbon {formatRupiah(worker.advanceBalance)}</li>
          </ul>
        </section>
      ))}
      {load.data && load.data.workers.length > 0 ? (
        <section aria-label="Jumlah tim" className="flex flex-col gap-0.5 rounded-2xl border bg-surface/60 p-4 text-sm font-semibold tabular-nums">
          <p>Gaji dibayar {formatRupiah(load.data.totals.paid)}</p>
          <p>Kasbon diberikan {formatRupiah(load.data.totals.advancesGiven)}</p>
          <p>Sisa kasbon {formatRupiah(load.data.totals.advanceBalance)}</p>
        </section>
      ) : null}
    </div>
  );
}

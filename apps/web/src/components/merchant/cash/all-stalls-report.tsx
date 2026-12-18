'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { Store } from 'lucide-react';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { useLoad } from '@/lib/use-load';

/**
 * The owner's stalls added together for the same period as the report above it (Juragan, owner only). It shows only when the owner
 * really has more than one stall at work, so a Juragan with a single stall sees nothing new. If it cannot load, the report of this
 * stall is still there; this block just stays out.
 */
export function AllStallsReport({ from, to }: { from: string; to: string }) {
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('lapak.kelola') && canUse('multi_stall', storePlan(store));
  const report = useLoad(
    (signal) => api.request('getStallsCashReport', { params: { storeId: store.storeId }, query: { from, to }, signal }),
    allowed ? `${store.storeId}:${from}:${to}` : null,
  );
  const data = report.data;
  if (!allowed || !data || data.stalls.length < 2) return null;

  return (
    <section aria-labelledby="semua-lapak" className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="flex items-start gap-3 border-b px-5 py-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-primary-strong">
          <Store className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="semua-lapak" className="text-base font-extrabold text-foreground">Semua lapak Anda</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Jumlah dari {data.stalls.length} lapak pada periode yang sama.</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 border-b bg-surface/60 px-5 py-4 text-center sm:text-left">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Uang masuk</p>
          <p className="mt-0.5 text-sm font-extrabold tabular-nums text-success-strong sm:text-base">{formatRupiah(data.moneyIn)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Uang keluar</p>
          <p className="mt-0.5 text-sm font-extrabold tabular-nums text-primary-strong sm:text-base">{formatRupiah(data.moneyOut)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Selisih bersih</p>
          <p className="mt-0.5 text-sm font-extrabold tabular-nums text-foreground sm:text-base">{formatRupiah(data.net)}</p>
        </div>
      </div>

      <ul className="divide-y">
        {data.stalls.map((stall) => (
          <li key={stall.storeId} className="space-y-1.5 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 truncate text-sm font-bold text-foreground">{stall.name}</span>
              {stall.isMain && <Badge tone="neutral">Utama</Badge>}
            </div>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted-foreground">Masuk</dt>
                <dd className="font-bold tabular-nums text-success-strong">{formatRupiah(stall.moneyIn)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Keluar</dt>
                <dd className="font-bold tabular-nums text-primary-strong">{formatRupiah(stall.moneyOut)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Selisih</dt>
                <dd className="font-bold tabular-nums text-foreground">{formatRupiah(stall.net)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}

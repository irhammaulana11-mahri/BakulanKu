'use client';

import { canUse } from '@bakulanku/shared';
import { Users } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/merchant/page-header';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { storePlan } from '@/lib/merchant/access';
import { cn } from '@/lib/utils';
import { AttendanceBoard } from './attendance-board';
import { MonthSummary } from './month-summary';
import { PayTab } from './pay-tab';
import { WorkerList } from './worker-list';

const TABS = [{ id: 'hari-ini', label: 'Hari ini' }, { id: 'rekap', label: 'Rekap bulan' }, { id: 'pekerja', label: 'Pekerja' }, { id: 'gaji', label: 'Gaji' }] as const;

/** The team of a stall for its owner: who is in today, the month, and who works here. */
export function TeamScreen() {
  const { store } = useMerchantStore();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('hari-ini');
  const allowed = store.permissions.includes('tim.kelola');
  const writable = allowed && canUse('workforce', storePlan(store));

  return (
    <main className="w-full pb-24 lg:pb-4">
      <PageHeader title="Tim dan absensi" subtitle="Catat siapa yang masuk dan siapa yang bekerja di lapak Anda." icon={Users} backHref="/pedagang/lainnya" />
      {!allowed ? (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Menu ini hanya untuk pemilik lapak.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {!writable ? <UpgradeHint feature="workforce" title="Tim dan absensi">Catat pekerja dan absensi mereka.</UpgradeHint> : null}
          <div role="tablist" aria-label="Bagian tim" className="grid grid-cols-4 gap-1 rounded-2xl border bg-surface/60 p-1">
            {TABS.map(({ id, label }) => (
              <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} onClick={() => setTab(id)}
                className={cn('min-h-12 cursor-pointer rounded-xl px-1 text-sm font-bold focus-visible:outline-2 focus-visible:outline-ring',
                  tab === id ? 'bg-card text-primary-strong shadow-card' : 'text-muted-foreground hover:text-foreground')}>
                {label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === 'hari-ini' ? <AttendanceBoard writable={writable} /> : null}
            {tab === 'rekap' ? <MonthSummary /> : null}
            {tab === 'pekerja' ? <WorkerList writable={writable} /> : null}
            {tab === 'gaji' ? <PayTab writable={writable} /> : null}
          </div>
        </div>
      )}
    </main>
  );
}

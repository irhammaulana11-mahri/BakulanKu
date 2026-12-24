'use client';

import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { api, type ResponseOf } from '@/lib/api';
import { formatWorkDays } from '@/lib/team';
import { useLoad } from '@/lib/use-load';
import { WorkerForm } from './worker-form';

type Worker = ResponseOf<'listWorkers'>['items'][number];

/** The people who work in this stall: add, change, or mark as no longer working. */
export function WorkerList({ writable }: { writable: boolean }) {
  const { store } = useMerchantStore();
  const workers = useLoad((signal) => api.request('listWorkers', { params: { storeId: store.storeId }, signal }), store.storeId);
  const staff = useLoad((signal) => api.request('listStaff', { params: { storeId: store.storeId }, signal }), writable ? store.storeId : null);
  const [editing, setEditing] = useState<Worker | null>(null);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');

  if (workers.error) return <ErrorBlock error={workers.error} onRetry={workers.reload} retrying={workers.loading} />;
  const data = workers.data;
  if (!data) return <p className="text-sm text-muted-foreground" role="status">Memuat pekerja…</p>;
  const full = data.activeCount >= data.limit;

  return (
    <div className="flex flex-col gap-3">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
      {writable ? (
        <>
          <Button type="button" variant="ghost" disabled={full} onClick={() => { setEditing(null); setOpen(true); }} className="gap-2 border border-border bg-card text-foreground hover:bg-surface">
            <Plus aria-hidden className="size-4" />
            Tambah pekerja
          </Button>
          <p className="text-xs text-muted-foreground">{data.activeCount} dari {data.limit} pekerja aktif dipakai.</p>
          {full ? <p className="text-sm font-semibold text-foreground">Pekerja aktif sudah sampai batas paket Anda ({data.limit}). Nonaktifkan seorang pekerja atau naikkan paket.</p> : null}
        </>
      ) : null}
      {data.items.length === 0 ? <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Belum ada pekerja.</p> : null}
      <ul className="flex flex-col gap-3">
        {data.items.map((worker) => (
          <li key={worker.id} className="flex items-start justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
            <div className="min-w-0">
              <p className="truncate text-base font-extrabold">{worker.name}</p>
              <p className="text-sm text-muted-foreground">{worker.task} · {formatWorkDays(worker.workDays)}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {worker.linkedName ? <Badge tone="success">Akun: {worker.linkedName}</Badge> : <Badge tone="outline">Tanpa akun</Badge>}
                {!worker.active ? <Badge tone="outline">Tidak aktif</Badge> : null}
              </div>
            </div>
            {writable ? (
              <Button type="button" variant="ghost" size="icon" aria-label={`Ubah ${worker.name}`} onClick={() => { setEditing(worker); setOpen(true); }}><Pencil aria-hidden className="size-4" /></Button>
            ) : null}
          </li>
        ))}
      </ul>
      <WorkerForm
        open={open}
        onOpenChange={setOpen}
        storeId={store.storeId}
        worker={editing}
        staff={staff.data?.items ?? []}
        linkedUserIds={data.items.flatMap((w) => (w.userId ? [w.userId] : []))}
        canActivate={!full}
        onSaved={() => { workers.reload(); setNotice('Pekerja tersimpan.'); }}
      />
    </div>
  );
}

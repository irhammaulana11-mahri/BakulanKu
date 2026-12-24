'use client';

import { useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { SelectField } from '@/components/ui/form-controls';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { PayWorker } from './pay-worker';

const deviceMonth = () => new Date().toISOString().slice(0, 7);

/** The pay tab: pick a worker, then see and pay their pay. */
export function PayTab({ writable }: { writable: boolean }) {
  const { store } = useMerchantStore();
  const workers = useLoad((signal) => api.request('listWorkers', { params: { storeId: store.storeId }, signal }), store.storeId);
  // Today in the stall's own time zone comes from the server, as in the attendance board.
  const clock = useLoad((signal) => api.request('getAttendanceMonth', { params: { storeId: store.storeId }, query: { month: deviceMonth() }, signal }), store.storeId);
  const [picked, setPicked] = useState('');
  const items = (workers.data?.items ?? []).filter((worker) => worker.active);
  useEffect(() => { if (!picked && items[0]) setPicked(items[0].id); }, [picked, items]);

  if (workers.error) return <ErrorBlock error={workers.error} onRetry={workers.reload} retrying={workers.loading} />;
  if (clock.error) return <ErrorBlock error={clock.error} onRetry={clock.reload} retrying={clock.loading} />;
  if (!workers.data || !clock.data) return <p className="text-sm text-muted-foreground" role="status">Memuat gaji…</p>;
  if (items.length === 0) return <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Belum ada pekerja. Tambahkan di tab Pekerja.</p>;
  const worker = items.find((item) => item.id === picked) ?? items[0]!;

  return (
    <div className="flex flex-col gap-4">
      <SelectField label="Pekerja" value={worker.id} onChange={setPicked} options={items.map((item) => ({ value: item.id, label: item.name }))} />
      <PayWorker key={worker.id} worker={worker} today={clock.data.today} writable={writable} />
    </div>
  );
}

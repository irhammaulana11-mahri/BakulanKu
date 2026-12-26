'use client';

import { Clock, LogIn, LogOut } from 'lucide-react';
import { formatRupiah } from '@bakulanku/shared';
import { useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { PageHeader } from '@/components/merchant/page-header';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api, ApiError, errorMessage, type ResponseOf } from '@/lib/api';
import { periodLabel } from '@/lib/payroll';
import { formatClock, STATUS_LABEL } from '@/lib/team';
import { useLoad } from '@/lib/use-load';

type Day = ResponseOf<'clockIn'>;

/** A worker with an account: Masuk and Pulang for today, and the days of this month. */
export function MyAttendance() {
  const { store } = useMerchantStore();
  const load = useLoad((signal) => api.request('getMyAttendance', { params: { storeId: store.storeId }, signal }), store.storeId);
  // Slips are not shown when the account is not a worker yet: that answer already stands in place of the screen.
  const slips = useLoad((signal) => api.request('getMyPayslips', { params: { storeId: store.storeId }, signal }), store.storeId);
  const [record, setRecord] = useState<Day | null | undefined>(undefined);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const header = <PageHeader title="Absen" subtitle="Catat jam masuk dan pulang Anda di lapak ini." backHref="/pedagang/lainnya" />;
  if (load.error) {
    const notWorker = load.error instanceof ApiError && load.error.code === 'bukan_pekerja';
    return <main className="w-full pb-24 lg:pb-4">{header}{notWorker ? <p className="rounded-2xl border bg-card p-4 text-sm">{errorMessage(load.error)}</p> : <ErrorBlock error={load.error} onRetry={load.reload} retrying={load.loading} />}</main>;
  }
  const data = load.data;
  if (!data) return <main className="w-full pb-24 lg:pb-4">{header}<p className="text-sm text-muted-foreground" role="status">Memuat absensi…</p></main>;

  const today = record === undefined ? data.todayRecord : record;
  const days = [...data.days.filter((day) => day.date !== today?.date), ...(today ? [today] : [])].sort((a, b) => b.date.localeCompare(a.date));

  async function tap(kind: 'clockIn' | 'clockOut') {
    setBusy(true); setFailure('');
    try {
      setRecord(await api.request(kind, { params: { storeId: store.storeId } }));
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const liveClock = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: data.timeZone,
    timeZoneName: 'short',
  }).format(now);

  return (
    <main className="w-full pb-24 lg:pb-4">
      {header}
      <div className="flex flex-col gap-4">
        <section aria-label="Absen hari ini" className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-base font-extrabold">{data.name}</p>
              <p className="text-sm text-muted-foreground">{data.task}</p>
            </div>
            <Badge tone={today?.status === 'hadir' ? 'success' : 'neutral'}>
              {today ? STATUS_LABEL[today.status] : 'Belum absen'}
            </Badge>
          </div>
          <div className="rounded-xl border border-border bg-surface/70 px-4 py-3 text-center">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Clock aria-hidden className="size-3.5 text-primary-strong" />
              Waktu lapak saat ini
            </p>
            <p suppressHydrationWarning className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums text-foreground">
              {liveClock}
            </p>
            {today ? (
              <p className="mt-1 text-xs font-semibold text-muted-foreground">
                {today.clockIn ? `Masuk ${formatClock(today.clockIn, data.timeZone)}` : ''}
                {today.clockOut ? ` · Pulang ${formatClock(today.clockOut, data.timeZone)}` : ''}
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">Anda belum absen hari ini.</p>
            )}
          </div>
          {!today ? <Button size="lg" className="w-full" loading={busy} onClick={() => tap('clockIn')}><LogIn aria-hidden />Masuk</Button> : null}
          {today && today.status === 'hadir' && today.clockIn && !today.clockOut ? <Button size="lg" variant="outline" className="w-full" loading={busy} onClick={() => tap('clockOut')}><LogOut aria-hidden />Pulang</Button> : null}
          {failure ? <FormError message={failure} /> : null}
        </section>
        {days.length > 0 ? (
          <section aria-labelledby="hari-bulan-ini" className="rounded-2xl border bg-card p-4 shadow-card">
            <h2 id="hari-bulan-ini" className="mb-2 text-base font-extrabold">Bulan ini</h2>
            <ul className="divide-y text-sm">
              {days.map((day) => (
                <li key={day.date} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="tabular-nums">{day.date.slice(8)}/{day.date.slice(5, 7)}</span>
                  <span className="font-semibold">{STATUS_LABEL[day.status]}</span>
                  <span className="tabular-nums text-muted-foreground">{formatClock(day.clockIn, data.timeZone)} – {formatClock(day.clockOut, data.timeZone)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {slips.data && slips.data.items.length > 0 ? (
          <section aria-labelledby="slip-saya" className="rounded-2xl border bg-card p-4 shadow-card">
            <h2 id="slip-saya" className="mb-2 text-base font-extrabold">Slip saya</h2>
            <ul className="divide-y text-sm">
              {slips.data.items.map((slip) => (
                <li key={slip.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span>{periodLabel(slip.kind, { from: slip.from, to: slip.to })}</span>
                  <span className="font-semibold tabular-nums">{formatRupiah(slip.total)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}

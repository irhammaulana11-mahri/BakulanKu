'use client';

import { ATTENDANCE_STATUSES } from '@bakulanku/shared';
import { useEffect, useState } from 'react';
import { DateStepperFilter } from '@/components/merchant/date-stepper';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { formatClock, STATUS_LABEL, type AttendanceStatus } from '@/lib/team';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';

type Day = ResponseOf<'setAttendance'>;
const deviceMonth = () => new Date().toISOString().slice(0, 7);

/** Who is in on one day: one row per active worker, five buttons for the status. The owner writes any day up to today. */
export function AttendanceBoard({ writable }: { writable: boolean }) {
  const { store } = useMerchantStore();
  const [date, setDate] = useState<string | null>(null);
  const month = date?.slice(0, 7) ?? deviceMonth();
  const load = useLoad((signal) => api.request('getAttendanceMonth', { params: { storeId: store.storeId }, query: { month }, signal }), `${store.storeId}:${month}`);
  // What was just saved shows at once; the next load of the month brings the same days from the server.
  const [saved, setSaved] = useState<Record<string, Day>>({});
  const [failures, setFailures] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const data = load.data;
  useEffect(() => { if (date === null && data) setDate(data.today); }, [date, data]);
  if (load.error) return <ErrorBlock error={load.error} onRetry={load.reload} retrying={load.loading} />;
  if (!data || !date) return <p className="text-sm text-muted-foreground" role="status">Memuat absensi…</p>;

  const workers = data.workers.filter((worker) => worker.active);

  async function mark(workerId: string, status: AttendanceStatus) {
    const key = `${workerId}:${date}`;
    setBusy(key);
    setFailures((prev) => ({ ...prev, [workerId]: '' }));
    try {
      const day = await api.request('setAttendance', { params: { storeId: store.storeId, workerId, date: date! }, body: { status } });
      setSaved((prev) => ({ ...prev, [key]: day }));
    } catch (error) {
      setFailures((prev) => ({ ...prev, [workerId]: errorMessage(error) }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <DateStepperFilter value={date} today={data.today} onChange={(next) => next <= data.today && setDate(next)} />
      {workers.length === 0 ? <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Belum ada pekerja. Tambahkan di tab Pekerja.</p> : null}
      <ul className="flex flex-col gap-3">
        {workers.map((worker) => {
          const key = `${worker.workerId}:${date}`;
          const record = saved[key] ?? worker.days.find((day) => day.date === date) ?? null;
          return (
            <li key={worker.workerId} className="flex flex-col gap-2.5 rounded-2xl border bg-card p-4 shadow-card">
              <div className="flex items-baseline justify-between gap-2">
                <p className="min-w-0 truncate text-base font-extrabold">{worker.name}</p>
                <p className="shrink-0 text-xs font-semibold text-muted-foreground">{worker.task}</p>
              </div>
              {record?.clockIn ? (
                <p className="text-xs text-muted-foreground">Masuk {formatClock(record.clockIn, data.timeZone)} · Pulang {formatClock(record.clockOut, data.timeZone)}</p>
              ) : null}
              <div role="group" aria-label={`Absensi ${worker.name}`} className="grid grid-cols-5 gap-1">
                {ATTENDANCE_STATUSES.map((status) => {
                  const on = record?.status === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={on}
                      disabled={!writable || busy === key}
                      onClick={() => mark(worker.workerId, status)}
                      className={cn(
                        'min-h-12 cursor-pointer rounded-xl border text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60',
                        on ? 'border-primary-strong bg-primary text-primary-foreground' : 'border-border bg-surface/60 text-foreground hover:bg-surface',
                      )}
                    >
                      {STATUS_LABEL[status]}
                    </button>
                  );
                })}
              </div>
              {failures[worker.workerId] ? <FormError message={failures[worker.workerId]} /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

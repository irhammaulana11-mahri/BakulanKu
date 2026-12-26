'use client';

import { Archive, CalendarClock, HardDrive, ShieldCheck } from 'lucide-react';
import { formatBackupSize, type BackupList, type BackupSettings } from './backup-format';

function formatWibDateParts(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '-', time: '-' };
  const date = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(d);
  const time = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(d);
  return { date, time: `Pukul ${time.replace(':', '.')} WIB` };
}

/** The four headline numbers at the top of the backup screen. */
export function BackupSummaryCards({ data, settings, activeBackup, scheduleEnabled }: {
  data: BackupList;
  settings: BackupSettings | undefined;
  activeBackup: boolean;
  scheduleEnabled: boolean;
}) {
  const { summary, items } = data;
  const latestSuccessItem = items.find((item) => item.status === 'berhasil' && item.sizeBytes !== null);
  const lastSuccessParts = data.lastSuccessAt ? formatWibDateParts(data.lastSuccessAt) : null;
  const nextRunParts = summary.nextRunAt ? formatWibDateParts(summary.nextRunAt) : null;

  return (
    <section aria-label="Ringkasan pencadangan" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
      <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground">Ukuran tersimpan</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
            {summary.storedBytes > 0 ? formatBackupSize(summary.storedBytes) : '0 B'}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {items.length} catatan{latestSuccessItem ? ` · Terbaru ${formatBackupSize(latestSuccessItem.sizeBytes)}` : ''}
          </p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
          <Archive aria-hidden className="size-5" />
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-success/30 bg-success-soft/45 p-4 shadow-card">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground">Backup terakhir</p>
          <p className="mt-1 truncate text-xl font-bold tabular-nums text-success-strong">
            {lastSuccessParts ? lastSuccessParts.date : 'Belum ada'}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {lastSuccessParts ? lastSuccessParts.time : 'Belum pernah tercatat'} ·{' '}
            {activeBackup ? 'Berjalan' : data.stale ? 'Perlu cek' : 'Terjaga'}
          </p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-success text-primary-foreground">
          <ShieldCheck aria-hidden className="size-5" />
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground">Jadwal berikutnya</p>
          <p className="mt-1 truncate text-xl font-bold tabular-nums text-primary-strong">
            {scheduleEnabled && nextRunParts
              ? nextRunParts.time
              : scheduleEnabled
                ? 'Terjadwal'
                : 'Nonaktif'}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {scheduleEnabled && nextRunParts
              ? `${nextRunParts.date}${settings ? ` · ${settings.times.length}× sehari` : ''}`
              : 'Jadwal otomatis dimatikan'}
          </p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <CalendarClock aria-hidden className="size-5" />
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground">Disk bebas &amp; database</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {summary.diskFreeBytes !== null ? formatBackupSize(summary.diskFreeBytes) : 'Belum tercatat'}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            Ukuran DB: {summary.databaseSizeBytes !== null ? formatBackupSize(summary.databaseSizeBytes) : 'Belum tercatat'}
          </p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface text-primary-strong">
          <HardDrive aria-hidden className="size-5" />
        </span>
      </div>
    </section>
  );
}

'use client';

import {
  AlertTriangle,
  Archive,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  HardDrive,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useAdminRefresh } from './admin-shell';
import {
  BACKUP_KIND_LABELS,
  BACKUP_STATUS_LABELS,
  BACKUP_STATUS_TONES,
  formatBackupSize,
  hasRunningBackup,
  staleWarningMessage,
  type BackupList,
} from './backup-format';
import { ConfirmDialog } from './confirm-dialog';
import { useWide } from './use-wide';

const POLL_INTERVAL_MS = 10_000;
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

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

/** Admin database backup status, manual trigger, and history list. */
export function BackupPanel({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const wide = useWide();
  const { data, error, loading, reload, setData } = useLoad(
    (signal) => api.request('getAdminBackups', { signal }),
    'admin-backups',
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [requestError, setRequestError] = useState<string>();
  const [requestedSuccess, setRequestedSuccess] = useState(false);
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    if (error && isAccessLost(error)) onAccessLost(error);
  }, [error, onAccessLost]);

  const items = data?.items ?? [];
  const activeBackup = hasRunningBackup(items);

  useAdminRefresh({
    onRefresh: reload,
    loading,
    note: 'Waktu ditampilkan menurut WIB.',
    action: {
      label: 'Backup Sekarang',
      disabled: activeBackup || requesting,
      loading: requesting,
      onClick: () => {
        setRequestError(undefined);
        setConfirmOpen(true);
      },
    },
  });

  useEffect(() => {
    if (!activeBackup) {
      setRequestedSuccess(false);
      return;
    }

    let timer: ReturnType<typeof setInterval> | null = null;
    let controller: AbortController | null = null;

    const poll = () => {
      if (document.visibilityState !== 'visible') return;
      controller?.abort();
      controller = new AbortController();
      api.request('getAdminBackups', { signal: controller.signal }).then(
        (next) => {
          setData(next);
        },
        (err: unknown) => {
          if (controller?.signal.aborted) return;
          if (isAccessLost(err)) onAccessLost(err);
        },
      );
    };

    const startTimer = () => {
      if (timer !== null) return;
      timer = setInterval(poll, POLL_INTERVAL_MS);
    };

    const stopTimer = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      controller?.abort();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        poll();
        startTimer();
      } else {
        stopTimer();
      }
    };

    if (document.visibilityState === 'visible') startTimer();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stopTimer();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeBackup, onAccessLost, setData]);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, safePage, pageSize]);

  async function requestBackup() {
    setRequesting(true);
    setRequestError(undefined);
    try {
      const created = await api.request('requestAdminBackup');
      setConfirmOpen(false);
      setRequestedSuccess(true);
      const current: BackupList = data ?? { items: [], lastSuccessAt: null, stale: true };
      setData({
        ...current,
        items: [created, ...current.items.filter((item) => item.id !== created.id)],
      });
      setPage(1);
    } catch (err) {
      setConfirmOpen(false);
      if (isAccessLost(err)) {
        onAccessLost(err);
      } else {
        setRequestError(errorMessage(err));
      }
    } finally {
      setRequesting(false);
    }
  }

  if (loading && !data) {
    return <StatusBlock kind="loading" title="Memuat riwayat cadangan…" />;
  }

  if (error && !data) {
    return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  }

  if (!data) return null;

  const latestSuccessItem = items.find((item) => item.status === 'berhasil' && item.sizeBytes !== null);
  const totalBytes = items.reduce((sum, item) => sum + (item.sizeBytes ?? 0), 0);
  const warning = staleWarningMessage(data.stale, data.lastSuccessAt);
  const lastSuccessParts = data.lastSuccessAt ? formatWibDateParts(data.lastSuccessAt) : null;
  const startRow = items.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endRow = Math.min(items.length, safePage * pageSize);

  return (
    <div className="space-y-5">
      {/* 4 Stat Cards */}
      <section aria-label="Ringkasan pencadangan" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Backup Tersimpan</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-foreground">{items.length}</p>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {totalBytes > 0 ? `Total ${formatBackupSize(totalBytes)}` : 'Belum ada berkas'}
            </p>
          </div>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <Archive aria-hidden className="size-5" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-success/30 bg-success-soft/45 p-4 shadow-card">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Backup Terakhir</p>
            <p className="mt-1 truncate text-xl font-extrabold tabular-nums text-success-strong">
              {lastSuccessParts ? lastSuccessParts.date : 'Belum ada'}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {lastSuccessParts ? lastSuccessParts.time : 'Belum pernah tercatat'}
            </p>
          </div>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-success text-primary-foreground">
            <ShieldCheck aria-hidden className="size-5" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Jadwal Otomatis</p>
            <p className="mt-1 text-xl font-extrabold text-primary-strong">3× sehari</p>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">01.30, 11.30, 18.30 WIB</p>
          </div>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <CalendarClock aria-hidden className="size-5" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Status Cadangan</p>
            <p className="mt-1 text-xl font-extrabold text-foreground">
              {activeBackup ? 'Berjalan' : data.stale ? 'Perlu cek' : 'Terjaga'}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {latestSuccessItem ? `Terbaru ${formatBackupSize(latestSuccessItem.sizeBytes)}` : 'Database utama'}
            </p>
          </div>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface text-primary-strong">
            <HardDrive aria-hidden className="size-5" />
          </span>
        </div>
      </section>

      {/* Alerts */}
      {warning && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-primary-strong/30 bg-primary-soft p-4 text-sm font-semibold text-primary-strong"
        >
          <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>{warning}</span>
        </div>
      )}

      {requestedSuccess && activeBackup && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-4 text-sm font-semibold text-foreground"
        >
          <Clock aria-hidden className="size-4 shrink-0 text-primary-strong" />
          Menunggu server membuat cadangan baru (sekitar 1 menit).
        </p>
      )}

      {requestError && <FormError message={requestError} />}

      {/* 2-Column Info & Procedure Grid */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border bg-card p-5 shadow-card lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                <Server aria-hidden className="size-4" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-foreground">Backup Otomatis & Lokasi Server</h2>
                <p className="text-xs text-muted-foreground">
                  Dijalankan server sesuai jadwal (WIB). Cadangan lama dibersihkan otomatis sesuai retensi.
                </p>
              </div>
            </div>
            <Badge tone={activeBackup ? 'warning' : 'success'}>
              {activeBackup ? 'Proses berjalan' : 'Aktif'}
            </Badge>
          </div>

          <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-surface/60 p-3">
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Frekuensi</dt>
              <dd className="mt-1 text-sm font-bold text-foreground">3× setiap hari</dd>
              <dd className="mt-0.5 text-xs text-muted-foreground tabular-nums">01.30, 11.30, 18.30 WIB</dd>
            </div>
            <div className="rounded-xl border border-border bg-surface/60 p-3">
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Retensi</dt>
              <dd className="mt-1 text-sm font-bold text-foreground">Bertingkat</dd>
              <dd className="mt-0.5 text-xs text-muted-foreground">3 hari penuh · 2 mgg · 2 bln</dd>
            </div>
            <div className="rounded-xl border border-border bg-surface/60 p-3">
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Akses Berkas</dt>
              <dd className="mt-1 text-sm font-bold text-foreground">Khusus server</dd>
              <dd className="mt-0.5 text-xs text-muted-foreground">Tidak diunduh lewat web</dd>
            </div>
          </dl>

          <div className="mt-3 rounded-xl border border-border bg-surface/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            Direktori server:{' '}
            <code className="rounded bg-card px-1.5 py-0.5 font-mono text-foreground break-all">
              /srv/data/bakulanku/backup/db
            </code>
          </div>
        </div>

        <div className="rounded-2xl border border-success/30 bg-success-soft/45 p-5 shadow-card lg:col-span-5">
          <div className="flex items-center gap-2 text-success-strong">
            <ShieldCheck aria-hidden className="size-5 shrink-0" />
            <h2 className="text-base font-extrabold">Prosedur Pemulihan Aman</h2>
          </div>
          <ol className="mt-3 space-y-1.5 text-xs leading-relaxed text-foreground">
            <li>1. File cadangan berisi data semua toko sehingga hanya dapat diambil langsung dari server.</li>
            <li>2. Verifikasi checksum dan isi dump sebelum menjalankan pemulihan database.</li>
            <li>3. Buat cadangan pengaman kondisi terakhir lebih dulu sebelum menimpa data.</li>
            <li>4. Jalankan uji pemulihan berkala menggunakan <code className="rounded bg-card px-1 py-0.5 font-mono">restore-test.sh</code>.</li>
          </ol>
          <p className="mt-3 text-xs font-semibold text-success-strong">
            Simpan salinan cadangan di luar server secara berkala untuk mitigasi bencana.
          </p>
        </div>
      </section>

      {/* History Table */}
      <section aria-labelledby="riwayat-pencadangan" className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5">
          <h2 id="riwayat-pencadangan" className="text-base font-extrabold">
            Riwayat Pencadangan
          </h2>
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">
            {items.length} catatan
          </span>
        </div>

        {items.length === 0 ? (
          <div className="p-4">
            <StatusBlock
              kind="empty"
              title="Belum ada riwayat"
              description="Belum ada riwayat pencadangan database yang tercatat."
            />
          </div>
        ) : wide ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Riwayat pencadangan database</caption>
              <thead className="border-b bg-surface">
                <tr>
                  {['Waktu', 'Jenis', 'Berkas', 'Ukuran', 'Status', 'Keterangan'].map((name) => (
                    <th key={name} scope="col" className="px-4 py-3 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {pagedItems.map((item) => (
                  <tr key={item.id} className="align-top transition-colors hover:bg-surface/80">
                    <td className="px-4 py-3 text-sm font-semibold whitespace-nowrap tabular-nums text-foreground">
                      {formatTime(item.finishedAt ?? item.startedAt ?? item.requestedAt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={item.kind === 'manual' ? 'neutral' : 'success'}>
                        {BACKUP_KIND_LABELS[item.kind]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs break-all text-muted-foreground">
                      {item.fileName ?? '-'}
                    </td>
                    <td className="px-4 py-3 text-sm font-bold whitespace-nowrap tabular-nums text-foreground">
                      {formatBackupSize(item.sizeBytes)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={BACKUP_STATUS_TONES[item.status]}>{BACKUP_STATUS_LABELS[item.status]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-sm break-words">
                      {item.status === 'gagal' && item.error ? (
                        <span className="font-medium text-destructive">{item.error}</span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {pagedItems.map((item) => (
              <li key={item.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-foreground">{BACKUP_KIND_LABELS[item.kind]}</p>
                  <Badge tone={BACKUP_STATUS_TONES[item.status]}>{BACKUP_STATUS_LABELS[item.status]}</Badge>
                </div>
                <p className="text-sm tabular-nums text-muted-foreground">
                  {formatTime(item.finishedAt ?? item.startedAt ?? item.requestedAt)} · {formatBackupSize(item.sizeBytes)}
                </p>
                {item.fileName && (
                  <p className="font-mono text-xs break-all text-muted-foreground">{item.fileName}</p>
                )}
                {item.status === 'gagal' && item.error && (
                  <p className="rounded-lg bg-primary-soft px-3 py-2 text-xs font-semibold break-words text-primary-strong">
                    {item.error}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-surface/40 px-4 py-3 text-xs text-muted-foreground sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <span>Tampilkan</span>
              <select
                aria-label="Jumlah baris per halaman"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="min-h-12 min-w-12 rounded-lg border border-border bg-card px-2 font-bold text-foreground"
              >
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
              <span>baris · Menampilkan {startRow}–{endRow} dari {items.length} backup</span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Halaman pertama"
                disabled={safePage <= 1}
                onClick={() => setPage(1)}
                className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronsLeft aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Halaman sebelumnya"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft aria-hidden className="size-4" />
              </button>
              <span className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg bg-primary px-3 font-extrabold tabular-nums text-primary-foreground">
                {safePage}
              </span>
              <button
                type="button"
                aria-label="Halaman berikutnya"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Halaman terakhir"
                disabled={safePage >= totalPages}
                onClick={() => setPage(totalPages)}
                className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronsRight aria-hidden className="size-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmOpen}
        title="Minta cadangan database sekarang?"
        description="Server akan membuat salinan database terbaru. Proses ini berjalan di latar belakang sekitar 1 menit."
        confirmLabel="Ya, cadangkan"
        cancelLabel="Batal"
        loading={requesting}
        onConfirm={requestBackup}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

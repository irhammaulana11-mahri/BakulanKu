'use client';

import { AlertTriangle, Clock, DatabaseBackup, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

  useEffect(() => {
    if (error && isAccessLost(error)) onAccessLost(error);
  }, [error, onAccessLost]);

  useAdminRefresh({
    onRefresh: reload,
    loading,
    note: 'Waktu ditampilkan menurut WIB.',
  });

  const items = data?.items ?? [];
  const activeBackup = hasRunningBackup(items);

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
  const warning = staleWarningMessage(data.stale, data.lastSuccessAt);

  return (
    <div className="space-y-5">
      <section aria-labelledby="status-cadangan" className="rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <DatabaseBackup aria-hidden className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 id="status-cadangan" className="text-sm font-bold text-muted-foreground">
                Cadangan terakhir yang berhasil
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-extrabold tabular-nums text-foreground">
                  {data.lastSuccessAt
                    ? `${formatTime(data.lastSuccessAt)}${latestSuccessItem ? ` · ${formatBackupSize(latestSuccessItem.sizeBytes)}` : ''}`
                    : 'Belum pernah ada cadangan'}
                </p>
                {!data.stale && data.lastSuccessAt && <Badge tone="success">Terjaga</Badge>}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <Button
              type="button"
              disabled={activeBackup || requesting}
              loading={requesting}
              onClick={() => {
                setRequestError(undefined);
                setConfirmOpen(true);
              }}
              className="w-full sm:w-auto"
            >
              Cadangkan sekarang
            </Button>
            {activeBackup && (
              <p className="text-xs font-medium text-muted-foreground sm:text-right">
                Sedang ada cadangan yang menunggu atau berjalan. Tombol aktif kembali setelah selesai.
              </p>
            )}
          </div>
        </div>

        {warning && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-primary-strong/30 bg-primary-soft p-3.5 text-sm font-semibold text-primary-strong"
          >
            <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span>{warning}</span>
          </div>
        )}

        {requestedSuccess && activeBackup && (
          <p
            role="status"
            className="mt-4 flex items-center gap-2 rounded-xl border border-border bg-surface p-3.5 text-sm font-semibold text-foreground"
          >
            <Clock aria-hidden className="size-4 shrink-0 text-primary-strong" />
            Menunggu server (sekitar 1 menit)
          </p>
        )}

        {requestError && (
          <div className="mt-4">
            <FormError message={requestError} />
          </div>
        )}
      </section>

      <section aria-label="Catatan penyimpanan cadangan" className="rounded-2xl border bg-surface p-4 text-sm text-foreground">
        <div className="flex items-start gap-3">
          <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-primary-strong" />
          <div className="min-w-0 space-y-1">
            <p className="break-words">
              File cadangan berisi data semua toko, jadi tidak bisa diunduh lewat web. Ambil dari server di{' '}
              <code className="rounded bg-card px-1.5 py-0.5 font-mono text-xs break-all">/srv/data/bakulanku/backup/db</code>.
            </p>
            <p className="text-muted-foreground">Cadangan otomatis berjalan 3 kali sehari (01.30, 11.30, 18.30 WIB). Disimpan semua selama 3 hari terakhir, lalu satu per hari sampai 2 minggu, lalu satu per minggu sampai 2 bulan.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="riwayat-pencadangan" className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="border-b px-4 py-3.5 sm:px-5">
          <h2 id="riwayat-pencadangan" className="text-base font-extrabold">
            Riwayat Pencadangan
          </h2>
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
                  {['Jenis', 'Waktu', 'Status', 'Ukuran', 'Nama berkas', 'Galat'].map((name) => (
                    <th key={name} scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((item) => (
                  <tr key={item.id} className="align-top transition-colors hover:bg-surface/80">
                    <td className="px-4 py-3 text-sm font-semibold whitespace-nowrap">
                      {BACKUP_KIND_LABELS[item.kind]}
                    </td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatTime(item.finishedAt ?? item.startedAt ?? item.requestedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={BACKUP_STATUS_TONES[item.status]}>{BACKUP_STATUS_LABELS[item.status]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap tabular-nums">
                      {formatBackupSize(item.sizeBytes)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs break-all text-muted-foreground">
                      {item.fileName ?? '-'}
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
            {items.map((item) => (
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

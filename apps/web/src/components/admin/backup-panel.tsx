'use client';

import { AlertTriangle, Clock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useAdminRefresh } from './admin-shell';
import { hasRunningBackup, hasRunningVerification, schedulerWarningMessage, staleWarningMessage, type BackupList, type BackupSettings } from './backup-format';
import { BackupSettingsCard } from './backup-settings-card';
import { ConfirmDialog } from './confirm-dialog';
import { useWide } from './use-wide';
import { BackupHistory } from './backup-history';
import { BackupInfoGrid } from './backup-info-grid';
import { BackupSummaryCards } from './backup-summary-cards';

const POLL_INTERVAL_MS = 3_000;

/** Admin database backup status, schedule/retention settings, verification, and history list. */
export function BackupPanel({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const wide = useWide();
  const { data, error, loading, reload, setData } = useLoad(
    (signal) => api.request('getAdminBackups', { signal }),
    'admin-backups',
  );
  const {
    data: settings,
    error: settingsError,
    loading: settingsLoading,
    reload: reloadSettings,
    setData: setSettings,
  } = useLoad(
    (signal) => api.request('getAdminBackupSettings', { signal }),
    'admin-backup-settings',
  );

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [requestError, setRequestError] = useState<string>();
  const [requestedSuccess, setRequestedSuccess] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string>();
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    if (error && isAccessLost(error)) onAccessLost(error);
  }, [error, onAccessLost]);

  useEffect(() => {
    if (settingsError && isAccessLost(settingsError)) onAccessLost(settingsError);
  }, [settingsError, onAccessLost]);

  const items = data?.items ?? [];
  const activeBackup = hasRunningBackup(items);
  const activeVerification = hasRunningVerification(items);
  const shouldPoll = activeBackup || activeVerification;

  const refreshAll = useCallback(() => {
    reload();
    reloadSettings();
  }, [reload, reloadSettings]);

  useAdminRefresh({
    onRefresh: refreshAll,
    loading: loading || settingsLoading,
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
    }
  }, [activeBackup]);

  useEffect(() => {
    if (!shouldPoll) return;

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
  }, [shouldPoll, onAccessLost, setData]);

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
      if (data) {
        const current: BackupList = data;
        setData({ ...current, items: [created, ...current.items.filter((item) => item.id !== created.id)] });
      } else {
        reload();
      }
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

  async function requestVerification(backupId: string) {
    setVerifyingId(backupId);
    setVerifyError(undefined);
    try {
      const updated = await api.request('verifyAdminBackup', { params: { backupId } });
      if (data) {
        setData({
          ...data,
          items: data.items.map((item) => (item.id === updated.id ? updated : item)),
        });
      } else {
        reload();
      }
    } catch (err) {
      if (isAccessLost(err)) {
        onAccessLost(err);
      } else {
        setVerifyError(errorMessage(err));
      }
    } finally {
      setVerifyingId(null);
    }
  }

  function handleSettingsSaved(saved: BackupSettings) {
    setSettings(saved);
    reload();
  }

  if (loading && !data) {
    return <StatusBlock kind="loading" title="Memuat riwayat cadangan…" />;
  }

  if (error && !data) {
    return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  }

  if (!data) return null;

  const { summary } = data;
  const warning = staleWarningMessage(data.stale, data.lastSuccessAt);
  const schedulerWarning = schedulerWarningMessage(summary.schedulerAlive, summary.schedulerSeenAt);
  const scheduleEnabled = settings ? settings.enabled : summary.scheduleEnabled;

  return (
    <div className="space-y-5">
      <BackupSummaryCards data={data} settings={settings} activeBackup={activeBackup} scheduleEnabled={scheduleEnabled} />

      {/* Alerts */}
      {schedulerWarning && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-primary-strong/30 bg-primary-soft p-4 text-sm font-semibold text-primary-strong"
        >
          <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            {schedulerWarning}
            {summary.schedulerSeenAt ? ` Terakhir melapor: ${formatTime(summary.schedulerSeenAt)}.` : ''}
          </span>
        </div>
      )}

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
      {verifyError && <FormError message={verifyError} />}


      <BackupInfoGrid
        summary={summary}
        settings={settings}
        settingsError={settingsError}
        activeBackup={activeBackup}
        scheduleEnabled={scheduleEnabled}
      />

      {/* Schedule & Retention Settings Panel */}
      <BackupSettingsCard
        settings={settings}
        loading={settingsLoading}
        error={settingsError}
        onRetry={reloadSettings}
        onSaved={handleSettingsSaved}
        onAccessLost={onAccessLost}
      />

      <BackupHistory
        items={items}
        pagedItems={pagedItems}
        wide={wide}
        verifyingId={verifyingId}
        onVerify={requestVerification}
        page={safePage}
        pageSize={pageSize}
        totalPages={totalPages}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />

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

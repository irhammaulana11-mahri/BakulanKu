'use client';

import { CheckCircle2, SlidersHorizontal } from 'lucide-react';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SwitchField } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { formatRetentionSummary, formatScheduleTimes, type BackupSettings } from './backup-format';
import { BackupSettingsSheet } from './backup-settings-sheet';
import { useBackupSettingsForm } from './use-backup-settings-form';

interface BackupSettingsCardProps {
  settings: BackupSettings | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onSaved: (saved: BackupSettings) => void;
  onAccessLost: (error: unknown) => void;
}

/** Compact schedule toggle card with full schedule & retention configuration in a modal sheet. */
export function BackupSettingsCard({
  settings,
  loading,
  error,
  onRetry,
  onSaved,
  onAccessLost,
}: BackupSettingsCardProps) {
  const {
    modalOpen, draft, fieldErrors, saveError, toggleError, savedNotice, saving, toggling, dirty,
    openSettingsModal, handleModalOpenChange, handleQuickToggle, updateDraft, handleTimeChange,
    handleAddTime, handleRemoveTime, handleRetentionChange, handleReset, handleSubmit,
  } = useBackupSettingsForm({ settings, onSaved, onAccessLost });

  if (loading && !settings) {
    return (
      <section aria-label="Pengaturan jadwal dan batas simpan" className="rounded-2xl border bg-card p-5 shadow-card">
        <StatusBlock kind="loading" title="Memuat pengaturan pencadangan…" />
      </section>
    );
  }

  if (error && !settings) {
    return (
      <section aria-label="Pengaturan jadwal dan batas simpan" className="rounded-2xl border bg-card p-5 shadow-card">
        <ErrorBlock error={error} onRetry={onRetry} retrying={loading} />
      </section>
    );
  }

  if (!settings || !draft) return null;

  return (
    <section
      aria-labelledby="judul-pengaturan-cadangan"
      className="rounded-2xl border bg-card p-4 shadow-card sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3.5">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <SlidersHorizontal aria-hidden className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 id="judul-pengaturan-cadangan" className="text-base font-bold text-foreground">
              Pengaturan Jadwal &amp; Batas Simpan
            </h2>
            <p className="text-xs text-muted-foreground">
              Atur kapan server membuat cadangan otomatis dan berapa lama berkas lama disimpan.
            </p>
          </div>
        </div>
        {settings.changedAt && (
          <span className="text-xs text-muted-foreground tabular-nums">
            Diubah: {formatTime(settings.changedAt)}
          </span>
        )}
      </div>

      <div className="mt-4 space-y-3">
        <SwitchField
          label="Aktifkan jadwal cadangan otomatis"
          description="Bila dimatikan, server tidak membuat cadangan terjadwal. Anda tetap bisa menekan Backup Sekarang kapan saja."
          checked={settings.enabled}
          disabled={toggling || saving}
          onChange={(checked) => void handleQuickToggle(checked)}
        />

        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface/50 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-xs">
            <p className="font-semibold text-foreground">Jadwal &amp; batas simpan aktif</p>
            <p className="mt-0.5 text-muted-foreground tabular-nums">
              {settings.times.length}× sehari ({formatScheduleTimes(settings.times)} WIB) · {formatRetentionSummary(settings)}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={openSettingsModal}
            className="w-full shrink-0 gap-2 sm:w-auto"
          >
            <SlidersHorizontal aria-hidden className="size-4 text-primary-strong" />
            Pengaturan
          </Button>
        </div>

        <FormError message={toggleError} />

        {savedNotice && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft/45 px-3.5 py-3 text-sm font-semibold text-success-strong"
          >
            <CheckCircle2 aria-hidden className="size-4 shrink-0" />
            {savedNotice}
          </p>
        )}
      </div>

      <BackupSettingsSheet
        open={modalOpen}
        onOpenChange={handleModalOpenChange}
        draft={draft}
        fieldErrors={fieldErrors}
        saveError={saveError}
        dirty={dirty}
        saving={saving}
        onSubmit={handleSubmit}
        onReset={handleReset}
        onDraftChange={updateDraft}
        onFieldChange={handleRetentionChange}
        onTimesChange={handleTimeChange}
        onAddTime={handleAddTime}
        onRemoveTime={handleRemoveTime}
      />
    </section>
  );
}

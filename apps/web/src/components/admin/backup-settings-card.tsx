'use client';

import { CheckCircle2, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SwitchField } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { formatRetentionSummary, formatScheduleTimes, isSettingsDirty, settingsToDraft, validateBackupSettings, type BackupSettings, type BackupSettingsDraft, type BackupSettingsFieldErrors } from './backup-format';
import { BackupSettingsSheet } from './backup-settings-sheet';
import { pickNextTime } from './backup-schedule-times';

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
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<BackupSettingsDraft | null>(() =>
    settings ? settingsToDraft(settings) : null,
  );
  const [fieldErrors, setFieldErrors] = useState<BackupSettingsFieldErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [toggleError, setToggleError] = useState<string>();
  const [savedNotice, setSavedNotice] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setDraft(settingsToDraft(settings));
    setFieldErrors({});
  }, [settings]);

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

  const dirty = isSettingsDirty(draft, settings);

  function openSettingsModal() {
    if (!settings) return;
    setDraft(settingsToDraft(settings));
    setFieldErrors({});
    setSaveError(undefined);
    setToggleError(undefined);
    setSavedNotice(undefined);
    setModalOpen(true);
  }

  function handleModalOpenChange(open: boolean) {
    if (saving) return;
    setModalOpen(open);
    if (!open && settings) {
      setDraft(settingsToDraft(settings));
      setFieldErrors({});
      setSaveError(undefined);
    }
  }

  async function handleQuickToggle(checked: boolean) {
    if (!settings || toggling || saving) return;
    setToggling(true);
    setToggleError(undefined);
    setSavedNotice(undefined);
    try {
      const saved = await api.request('saveAdminBackupSettings', {
        body: {
          enabled: checked,
          times: settings.times,
          keepAllDays: settings.keepAllDays,
          keepDailyDays: settings.keepDailyDays,
          keepWeeklyDays: settings.keepWeeklyDays,
          keepLatest: settings.keepLatest,
        },
      });
      setDraft(settingsToDraft(saved));
      setSavedNotice(
        saved.enabled
          ? 'Jadwal cadangan otomatis diaktifkan.'
          : 'Jadwal cadangan otomatis dimatikan.',
      );
      onSaved(saved);
    } catch (err) {
      if (isAccessLost(err)) {
        onAccessLost(err);
      } else {
        setToggleError(errorMessage(err));
      }
    } finally {
      setToggling(false);
    }
  }

  function updateDraft(next: BackupSettingsDraft) {
    setDraft(next);
    setSaveError(undefined);
  }

  function handleTimeChange(index: number, value: string) {
    if (!draft) return;
    const nextTimes = draft.times.map((t, i) => (i === index ? value : t));
    setFieldErrors((prev) => ({ ...prev, times: undefined }));
    updateDraft({ ...draft, times: nextTimes });
  }

  function handleAddTime() {
    if (!draft || draft.times.length >= 6) return;
    const nextTimes = [...draft.times, pickNextTime(draft.times)];
    setFieldErrors((prev) => ({ ...prev, times: undefined }));
    updateDraft({ ...draft, times: nextTimes });
  }

  function handleRemoveTime(index: number) {
    if (!draft || draft.times.length <= 1) return;
    const nextTimes = draft.times.filter((_, i) => i !== index);
    setFieldErrors((prev) => ({ ...prev, times: undefined }));
    updateDraft({ ...draft, times: nextTimes });
  }

  function handleRetentionChange(key: 'keepAllDays' | 'keepDailyDays' | 'keepWeeklyDays' | 'keepLatest', value: string) {
    if (!draft) return;
    const cleared: Record<typeof key, (keyof BackupSettingsFieldErrors)[]> = {
      keepAllDays: ['keepAllDays', 'keepDailyDays'],
      keepDailyDays: ['keepDailyDays', 'keepWeeklyDays'],
      keepWeeklyDays: ['keepWeeklyDays'],
      keepLatest: ['keepLatest'],
    };
    setFieldErrors((prev) => ({ ...prev, ...Object.fromEntries(cleared[key].map((k) => [k, undefined])) }));
    updateDraft({ ...draft, [key]: value });
  }

  function handleReset() {
    if (!settings) return;
    setDraft(settingsToDraft(settings));
    setFieldErrors({});
    setSaveError(undefined);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;

    const result = validateBackupSettings(draft);
    if (!result.ok) {
      setFieldErrors(result.errors);
      return;
    }

    setFieldErrors({});
    setSaveError(undefined);
    setSaving(true);
    try {
      const saved = await api.request('saveAdminBackupSettings', { body: result.body });
      setDraft(settingsToDraft(saved));
      setModalOpen(false);
      setSavedNotice('Pengaturan jadwal dan batas simpan berhasil disimpan.');
      onSaved(saved);
    } catch (err) {
      if (isAccessLost(err)) {
        onAccessLost(err);
      } else {
        setSaveError(errorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  }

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

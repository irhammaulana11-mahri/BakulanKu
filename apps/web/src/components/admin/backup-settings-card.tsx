'use client';

import { CalendarClock, CheckCircle2, Plus, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { FieldError, FieldShell, SwitchField, inputClass } from '@/components/ui/form-controls';
import { Sheet } from '@/components/ui/sheet';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  formatRetentionSummary,
  formatScheduleTimes,
  isSettingsDirty,
  settingsToDraft,
  validateBackupSettings,
  type BackupSettings,
  type BackupSettingsDraft,
  type BackupSettingsFieldErrors,
} from './backup-format';

interface BackupSettingsCardProps {
  settings: BackupSettings | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onSaved: (saved: BackupSettings) => void;
  onAccessLost: (error: unknown) => void;
}

const DEFAULT_ADD_TIME = '12:00';

function pickNextTime(existing: readonly string[]): string {
  const candidates = ['01:30', '06:00', '11:30', '15:00', '18:30', '22:00', DEFAULT_ADD_TIME];
  return candidates.find((c) => !existing.includes(c)) ?? '';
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
  const validatedPreview = validateBackupSettings(draft);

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

      <Sheet
        open={modalOpen}
        onOpenChange={handleModalOpenChange}
        title="Pengaturan Jadwal & Batas Simpan"
        description="Atur jam cadangan otomatis dan berapa lama berkas lama disimpan."
        className="sm:max-w-2xl"
        footer={(
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={!dirty || saving} onClick={handleReset}>
              <RotateCcw aria-hidden className="size-4" />
              Reset
            </Button>
            <Button type="submit" form="backup-settings-form" loading={saving} disabled={!dirty || saving}>
              Simpan Pengaturan
            </Button>
          </div>
        )}
      >
        <form id="backup-settings-form" onSubmit={handleSubmit} noValidate className="space-y-5">
          <SwitchField
            label="Aktifkan jadwal cadangan otomatis"
            description="Bila dimatikan, server tidak membuat cadangan terjadwal. Anda tetap bisa menekan Backup Sekarang kapan saja."
            checked={draft.enabled}
            onChange={(checked) => updateDraft({ ...draft, enabled: checked })}
          />

          {/* Schedule Hours */}
          <div className="space-y-2.5 rounded-xl border border-border bg-surface/50 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <CalendarClock aria-hidden className="size-4 text-primary-strong" />
                  Jam cadangan otomatis (WIB)
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Pilih 1 sampai 6 jam berbeda setiap hari. Penjadwal server memeriksa jam ini setiap menit.
                </p>
              </div>
              {draft.times.length < 6 && (
                <Button type="button" variant="outline" onClick={handleAddTime}>
                  <Plus aria-hidden className="size-4" />
                  Tambah jam
                </Button>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              {draft.times.map((time, index) => (
                <div key={index} className="flex items-center gap-1.5">
                  <input
                    type="time"
                    aria-label={`Jam cadangan ke-${index + 1} (WIB)`}
                    aria-invalid={fieldErrors.times ? true : undefined}
                    value={time}
                    onChange={(e) => handleTimeChange(index, e.target.value)}
                    className={cn(inputClass, 'w-auto min-w-32 font-bold tabular-nums')}
                  />
                  {draft.times.length > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Hapus jam ke-${index + 1}`}
                      onClick={() => handleRemoveTime(index)}
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <FieldError>{fieldErrors.times}</FieldError>
          </div>

          {/* Retention Limits */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">Batas simpan cadangan lama</h3>
              <p className="text-xs text-muted-foreground">
                Server membersihkan berkas lama secara bertahap agar ruang disk Anda tetap aman, tanpa menghapus semuanya.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FieldShell
                label="Simpan semua cadangan (hari)"
                hint="1–30 hari. Semua hasil cadangan pada rentang hari ini disimpan utuh agar Anda bisa memilih titik waktu dalam sehari."
                error={fieldErrors.keepAllDays}
              >
                {({ id, describedBy, invalid }) => (
                  <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={30}
                    step={1}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    value={draft.keepAllDays}
                    onChange={(e) => {
                      setFieldErrors((prev) => ({ ...prev, keepAllDays: undefined, keepDailyDays: undefined }));
                      updateDraft({ ...draft, keepAllDays: e.target.value });
                    }}
                    className={cn(inputClass, 'font-bold tabular-nums')}
                  />
                )}
              </FieldShell>

              <FieldShell
                label="Simpan 1 per hari sampai hari ke-"
                hint="3–90 hari (harus lebih lama dari simpan semua). Setelah lewat masa simpan semua, hanya 1 cadangan terbaru per hari yang disisakan."
                error={fieldErrors.keepDailyDays}
              >
                {({ id, describedBy, invalid }) => (
                  <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={3}
                    max={90}
                    step={1}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    value={draft.keepDailyDays}
                    onChange={(e) => {
                      setFieldErrors((prev) => ({ ...prev, keepDailyDays: undefined, keepWeeklyDays: undefined }));
                      updateDraft({ ...draft, keepDailyDays: e.target.value });
                    }}
                    className={cn(inputClass, 'font-bold tabular-nums')}
                  />
                )}
              </FieldShell>

              <FieldShell
                label="Simpan 1 per minggu sampai hari ke-"
                hint="14–365 hari (harus lebih lama dari simpan harian). Setelahnya hanya 1 cadangan terbaru per minggu yang disisakan; yang lebih tua dihapus."
                error={fieldErrors.keepWeeklyDays}
              >
                {({ id, describedBy, invalid }) => (
                  <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={14}
                    max={365}
                    step={1}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    value={draft.keepWeeklyDays}
                    onChange={(e) => {
                      setFieldErrors((prev) => ({ ...prev, keepWeeklyDays: undefined }));
                      updateDraft({ ...draft, keepWeeklyDays: e.target.value });
                    }}
                    className={cn(inputClass, 'font-bold tabular-nums')}
                  />
                )}
              </FieldShell>

              <FieldShell
                label="Minimal cadangan terbaru dijaga"
                hint="2–20 berkas. Berapa pun umurnya, jumlah cadangan terbaru ini tidak pernah dihapus agar Anda selalu punya salinan cadangan."
                error={fieldErrors.keepLatest}
              >
                {({ id, describedBy, invalid }) => (
                  <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={2}
                    max={20}
                    step={1}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    value={draft.keepLatest}
                    onChange={(e) => {
                      setFieldErrors((prev) => ({ ...prev, keepLatest: undefined }));
                      updateDraft({ ...draft, keepLatest: e.target.value });
                    }}
                    className={cn(inputClass, 'font-bold tabular-nums')}
                  />
                )}
              </FieldShell>
            </div>
          </div>

          {/* Live plain-language consequence summary */}
          {validatedPreview.ok && (
            <div className="rounded-xl border border-border bg-surface/60 px-3.5 py-3 text-xs leading-relaxed text-foreground">
              <p className="font-bold">Ringkasan aturan yang akan berlaku:</p>
              <p className="mt-1 text-muted-foreground">
                {validatedPreview.body.enabled
                  ? `Jadwal berjalan ${validatedPreview.body.times.length}× sehari (${formatScheduleTimes(validatedPreview.body.times)} WIB). `
                  : 'Jadwal otomatis dimatikan. '}
                Semua cadangan {validatedPreview.body.keepAllDays} hari terakhir disimpan; hari ke-
                {validatedPreview.body.keepAllDays + 1} sampai ke-{validatedPreview.body.keepDailyDays} disisakan 1 per hari;
                hari ke-{validatedPreview.body.keepDailyDays + 1} sampai ke-{validatedPreview.body.keepWeeklyDays} disisakan 1 per minggu;
                dan minimal {validatedPreview.body.keepLatest} cadangan terbaru selalu dijaga.
              </p>
            </div>
          )}

          <FormError message={saveError} />
        </form>
      </Sheet>
    </section>
  );
}

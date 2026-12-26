'use client';

import { RotateCcw } from 'lucide-react';
import { type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SwitchField } from '@/components/ui/form-controls';
import { Sheet } from '@/components/ui/sheet';
import { formatScheduleTimes, validateBackupSettings, type BackupSettingsDraft, type BackupSettingsFieldErrors } from './backup-format';
import { BackupScheduleTimes } from './backup-schedule-times';
import { BackupRetentionFields } from './backup-retention-fields';

export function BackupSettingsSheet({ open, onOpenChange, draft, fieldErrors, saveError, dirty, saving, onSubmit, onReset, onDraftChange, onFieldChange, onTimesChange, onAddTime, onRemoveTime }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: BackupSettingsDraft;
  fieldErrors: BackupSettingsFieldErrors;
  saveError: string | undefined;
  dirty: boolean;
  saving: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onReset: () => void;
  onDraftChange: (next: BackupSettingsDraft) => void;
  onFieldChange: (key: 'keepAllDays' | 'keepDailyDays' | 'keepWeeklyDays' | 'keepLatest', value: string) => void;
  onTimesChange: (index: number, value: string) => void;
  onAddTime: () => void;
  onRemoveTime: (index: number) => void;
}) {
  const validatedPreview = validateBackupSettings(draft);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Pengaturan Jadwal & Batas Simpan"
      description="Atur jam cadangan otomatis dan berapa lama berkas lama disimpan."
      className="sm:max-w-2xl"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={!dirty || saving} onClick={onReset}>
            <RotateCcw aria-hidden className="size-4" />
            Reset
          </Button>
          <Button type="submit" form="backup-settings-form" loading={saving} disabled={!dirty || saving}>
            Simpan Pengaturan
          </Button>
        </div>
      )}
    >
      <form id="backup-settings-form" onSubmit={onSubmit} noValidate className="space-y-5">
        <SwitchField
          label="Aktifkan jadwal cadangan otomatis"
          description="Bila dimatikan, server tidak membuat cadangan terjadwal. Anda tetap bisa menekan Backup Sekarang kapan saja."
          checked={draft.enabled}
          onChange={(checked) => onDraftChange({ ...draft, enabled: checked })}
        />

      <BackupScheduleTimes times={draft.times} error={fieldErrors.times} onChange={onTimesChange} onAdd={onAddTime} onRemove={onRemoveTime} />

      <BackupRetentionFields draft={draft} errors={fieldErrors} onFieldChange={onFieldChange} />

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
  );
}

'use client';

import { FieldShell, inputClass } from '@/components/ui/form-controls';
import { cn } from '@/lib/utils';
import { type BackupSettingsDraft, type BackupSettingsFieldErrors } from './backup-format';

type RetentionKey = 'keepAllDays' | 'keepDailyDays' | 'keepWeeklyDays' | 'keepLatest';

export function BackupRetentionFields({ draft, errors, onFieldChange }: {
  draft: BackupSettingsDraft;
  errors: BackupSettingsFieldErrors;
  onFieldChange: (key: RetentionKey, value: string) => void;
}) {
  return (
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
        error={errors.keepAllDays}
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
            onChange={(e) => onFieldChange('keepAllDays', e.target.value)}
            className={cn(inputClass, 'font-bold tabular-nums')}
          />
        )}
      </FieldShell>

      <FieldShell
        label="Simpan 1 per hari sampai hari ke-"
        hint="3–90 hari (harus lebih lama dari simpan semua). Setelah lewat masa simpan semua, hanya 1 cadangan terbaru per hari yang disisakan."
        error={errors.keepDailyDays}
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
            onChange={(e) => onFieldChange('keepDailyDays', e.target.value)}
            className={cn(inputClass, 'font-bold tabular-nums')}
          />
        )}
      </FieldShell>

      <FieldShell
        label="Simpan 1 per minggu sampai hari ke-"
        hint="14–365 hari (harus lebih lama dari simpan harian). Setelahnya hanya 1 cadangan terbaru per minggu yang disisakan; yang lebih tua dihapus."
        error={errors.keepWeeklyDays}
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
            onChange={(e) => onFieldChange('keepWeeklyDays', e.target.value)}
            className={cn(inputClass, 'font-bold tabular-nums')}
          />
        )}
      </FieldShell>

      <FieldShell
        label="Minimal cadangan terbaru dijaga"
        hint="2–20 berkas. Berapa pun umurnya, jumlah cadangan terbaru ini tidak pernah dihapus agar Anda selalu punya salinan cadangan."
        error={errors.keepLatest}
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
            onChange={(e) => onFieldChange('keepLatest', e.target.value)}
            className={cn(inputClass, 'font-bold tabular-nums')}
          />
        )}
      </FieldShell>
    </div>
  </div>
  );
}

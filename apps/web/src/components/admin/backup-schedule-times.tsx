'use client';

import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FieldError, inputClass } from '@/components/ui/form-controls';
import { cn } from '@/lib/utils';

const DEFAULT_ADD_TIME = '12:00';

export function pickNextTime(existing: readonly string[]): string {
  const candidates = ['01:30', '06:00', '11:30', '15:00', '18:30', '22:00', DEFAULT_ADD_TIME];
  return candidates.find((c) => !existing.includes(c)) ?? '';
}

export function BackupScheduleTimes({ times, error, onChange, onAdd, onRemove }: {
  times: string[];
  error: string | undefined;
  onChange: (index: number, value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  return (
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
      {times.length < 6 && (
        <Button type="button" variant="outline" onClick={onAdd}>
          <Plus aria-hidden className="size-4" />
          Tambah jam
        </Button>
      )}
    </div>

    <div className="flex flex-wrap gap-2.5 pt-1">
      {times.map((time, index) => (
        <div key={index} className="flex items-center gap-1.5">
          <input
            type="time"
            aria-label={`Jam cadangan ke-${index + 1} (WIB)`}
            aria-invalid={error ? true : undefined}
            value={time}
            onChange={(e) => onChange(index, e.target.value)}
            className={cn(inputClass, 'w-auto min-w-32 font-bold tabular-nums')}
          />
          {times.length > 1 && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Hapus jam ke-${index + 1}`}
              onClick={() => onRemove(index)}
            >
              <Trash2 aria-hidden className="size-4" />
            </Button>
          )}
        </div>
      ))}
    </div>
    <FieldError>{error}</FieldError>
  </div>
  );
}

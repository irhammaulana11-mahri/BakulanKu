'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useRef } from 'react';
import { formatCashDate, shiftIsoDate, todayIsoDate } from '@/lib/merchant/cash';
import { cn } from '@/lib/utils';

interface DateStepperFilterProps {
  value: string;
  onChange: (nextDate: string) => void;
  today?: string;
  allowClear?: boolean;
  emptyLabel?: string;
  className?: string;
}

/**
 * Pill date stepper matching the `< Hari ini · Sen, 14 Des 2026 >` control.
 * Tapping the center label opens the native date picker for quick jumps.
 */
export function DateStepperFilter({
  value,
  onChange,
  today: todayProp,
  allowClear = false,
  emptyLabel = 'Pilih tanggal',
  className,
}: DateStepperFilterProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const today = todayProp ?? todayIsoDate();
  const activeDate = value || today;
  const isToday = value === today;
  const hasValue = Boolean(value);

  const label = !hasValue
    ? emptyLabel
    : isToday
      ? `Hari ini · ${formatCashDate(value)}`
      : formatCashDate(value);

  function openPicker() {
    const input = inputRef.current;
    if (!input) return;
    if (typeof input.showPicker === 'function') {
      input.showPicker();
    } else {
      input.click();
    }
  }

  return (
    <div className={cn('flex w-full min-w-0 max-w-full items-center gap-1.5 sm:inline-flex sm:w-auto', className)}>
      <div className="inline-flex min-h-12 min-w-0 flex-1 items-center justify-between rounded-full border border-border bg-surface/60 p-0.5 sm:flex-initial">
        <button
          type="button"
          aria-label="Hari sebelumnya"
          title="Hari sebelumnya"
          onClick={() => onChange(hasValue ? shiftIsoDate(activeDate, -1) : today)}
          className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>

        <div className="relative flex min-w-0 flex-1 items-center justify-center sm:flex-initial">
          <span className="inline-flex min-h-12 min-w-12 max-w-full items-center justify-center rounded-full px-1.5 text-center text-xs font-bold leading-tight text-foreground sm:px-3 sm:text-sm sm:whitespace-nowrap">
            {label}
          </span>
          <input
            ref={inputRef}
            type="date"
            aria-label="Pilih tanggal"
            title="Ketuk untuk memilih tanggal"
            value={value}
            max={today}
            onClick={openPicker}
            onChange={(event) => onChange(event.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer rounded-full opacity-0"
          />
        </div>

        <button
          type="button"
          aria-label="Hari berikutnya"
          title="Hari berikutnya"
          disabled={!hasValue || activeDate >= today}
          onClick={() => onChange(shiftIsoDate(activeDate, 1))}
          className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </div>

      {allowClear && hasValue && (
        <button
          type="button"
          aria-label="Reset filter tanggal"
          title="Reset filter tanggal"
          onClick={() => onChange('')}
          className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}

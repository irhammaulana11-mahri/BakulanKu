'use client';

import { CircleAlert, Minus, Plus } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { formatQuantity, formatStock, parseStock } from '@bakulanku/shared';
import { formatAmountInput, parseAmountInput } from '@/lib/quantity-input';
import { formatRupiahInput, parseRupiahInput } from '@/lib/rupiah-input';
import { cn } from '@/lib/utils';

export const inputClass = cn(
  'min-h-12 w-full min-w-0 rounded-lg border border-border bg-card px-3 text-base text-foreground placeholder:text-muted-foreground transition-colors',
  'focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20',
  'disabled:opacity-50 aria-invalid:border-destructive',
);

export function FieldError({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm font-semibold text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

interface FieldShellProps {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  children: (ids: { id: string; describedBy?: string; invalid?: true }) => ReactNode;
}

/** Label, hint and error around one control, tied with aria-describedby. */
export function FieldShell({ label, hint, error, className, children }: FieldShellProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-base font-semibold">{label}</label>
      {children({ id, describedBy, invalid: error ? true : undefined })}
      {hint && <p id={hintId} className="text-sm text-muted-foreground">{hint}</p>}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

/** Rupiah amount typed with the number pad; shown as "38.000" after a fixed "Rp". */
export function RupiahField({ label, value, onChange, hint, error, className }: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  hint?: string;
  error?: string;
  className?: string;
}) {
  return (
    <FieldShell label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-bold text-muted-foreground">Rp</span>
          <input
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={formatRupiahInput(value)}
            onChange={(event) => onChange(parseRupiahInput(event.target.value))}
            className={cn(inputClass, 'pl-10 text-lg font-bold tabular-nums')}
          />
        </div>
      )}
    </FieldShell>
  );
}

const stepClass = 'inline-flex size-12 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-surface focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 aria-disabled:opacity-40';

/** Amount that can be typed ("1,5") or stepped with − and +, by whole units unless `step` says otherwise. */
export function AmountField({ label, value, onChange, unit, fractions, hint, error, className, step: size = '1' }: {
  label: string;
  /** Decimal string, e.g. "0.05" for a scale. */
  step?: string;
  /** As typed, e.g. "12" or "2,5". */
  value: string;
  onChange: (value: string) => void;
  unit: string;
  fractions: boolean;
  hint?: string;
  error?: string;
  className?: string;
}) {
  const parsed = parseAmountInput(value, { fractions: true });
  const current = parsed.ok && parsed.value !== null ? parseStock(parsed.value) : null;
  // An amount between two steps snaps to the next one.
  const step = (direction: 1 | -1) => {
    const now = current ?? 0n;
    const by = parseStock(size);
    const floor = (now / by) * by;
    const next = direction > 0 ? floor + by : floor === now ? now - by : floor;
    if (next >= 0n) onChange(formatAmountInput(formatStock(next)));
  };
  const downDisabled = current === null || current <= 0n;
  return (
    <FieldShell label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <div className="flex items-center gap-2">
          <button type="button" className={stepClass} aria-label={`Kurangi ${formatQuantity(size, unit)}`} aria-disabled={downDisabled || undefined}
            onClick={() => !downDisabled && step(-1)}>
            <Minus aria-hidden className="size-5" />
          </button>
          <div className="relative min-w-0 flex-1">
            <input
              id={id}
              type="text"
              inputMode={fractions ? 'decimal' : 'numeric'}
              autoComplete="off"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              className={cn(inputClass, 'pr-16 text-center text-lg font-bold tabular-nums')}
            />
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-semibold text-muted-foreground">{unit}</span>
          </div>
          <button type="button" className={stepClass} aria-label={`Tambah ${formatQuantity(size, unit)}`} onClick={() => step(1)}>
            <Plus aria-hidden className="size-5" />
          </button>
        </div>
      )}
    </FieldShell>
  );
}

/** Radio buttons drawn as big chips: one tap, no typing. */
export function ChoiceChips<T extends string>({ legend, name, options, value, onChange, error, hint, className }: {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T | '';
  onChange: (value: T) => void;
  error?: string;
  hint?: string;
  className?: string;
}) {
  const errorId = useId();
  return (
    <fieldset className={cn('flex flex-col gap-1.5', className)} aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 text-base font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'relative inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-full border-2 px-4 font-bold',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
              value === option.value ? 'border-foreground bg-foreground text-background' : 'border-muted-foreground bg-card text-foreground',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              // Covers the whole chip, so the tap target is the chip itself.
              className="absolute -inset-0.5 cursor-pointer appearance-none rounded-full opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  );
}

export function SelectField({ label, value, onChange, options, hint, error, className }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  hint?: string;
  error?: string;
  className?: string;
}) {
  return (
    <FieldShell label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <select id={id} aria-describedby={describedBy} aria-invalid={invalid} value={value} onChange={(event) => onChange(event.target.value)}
          className={cn(inputClass, 'appearance-auto')}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      )}
    </FieldShell>
  );
}

/** On/off choice with a sentence that says what it does. The whole row is the tap target. */
export function SwitchField({ label, description, checked, onChange, disabled = false, className }: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn(
      'relative flex min-h-12 items-center gap-3 rounded-lg border bg-card p-3',
      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
      disabled && 'cursor-not-allowed',
      className,
    )}>
      <div className="flex-1">
        <label htmlFor={id} className="block font-semibold">{label}</label>
        {description && <p id={`${id}-desc`} className="text-sm text-muted-foreground">{description}</p>}
      </div>
      <span aria-hidden className={cn('flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors', checked ? 'bg-success' : 'bg-muted-foreground', disabled && 'opacity-50')}>
        <span className={cn('size-6 rounded-full bg-card transition-transform', checked && 'translate-x-5')} />
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        disabled={disabled}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={description ? `${id}-desc` : undefined}
        className="absolute -inset-0.5 cursor-pointer appearance-none rounded-lg opacity-0"
      />
    </div>
  );
}

import { CircleAlert } from 'lucide-react';
import { useId, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type TextFieldProps = Omit<ComponentProps<'input'>, 'id'> & {
  label: string;
  /** Help shown under the field, e.g. an example. */
  hint?: string;
  /** Error shown under the field; marks the input invalid. */
  error?: string;
  /** Adds "(boleh dikosongkan)" to the label. */
  optional?: boolean;
  /** Subtle 1px border for dense toolbars/filters. */
  subtle?: boolean;
};

/** Labelled input. Hint and error are tied to the input with aria-describedby. */
export function TextField({ label, hint, error, optional = false, subtle = false, className, ...props }: TextFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-base font-semibold">
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (boleh dikosongkan)</span>}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          // 16px text stops mobile browsers zooming in on focus.
          'min-h-12 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground placeholder:text-muted-foreground transition-colors',
          subtle && 'border-border',
          'focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20',
          'disabled:opacity-50 aria-invalid:border-destructive',
        )}
        {...props}
      />
      {hint && <p id={hintId} className="text-sm break-words text-muted-foreground">{hint}</p>}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-semibold text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

type PhoneFieldProps = Omit<TextFieldProps, 'type' | 'label'> & { label?: string };

/** WhatsApp number field. The server normalises 08… and 628… with the shared phoneSchema. */
export function PhoneField({ label = 'Nomor WhatsApp', hint = 'Contoh: 0812 3456 7890', ...props }: PhoneFieldProps) {
  return <TextField type="tel" inputMode="tel" autoComplete="tel" label={label} hint={hint} {...props} />;
}

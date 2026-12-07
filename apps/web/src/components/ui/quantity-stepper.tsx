'use client';

import { formatQuantity, parseQuantity, type Quantity } from '@bakulanku/shared';
import { Minus, Plus } from 'lucide-react';
import { useId, type KeyboardEvent } from 'react';
import { canStep, stepQuantity, toQuantity, type StepDirection } from '@/lib/quantity-step';
import { cn } from '@/lib/utils';

interface QuantityStepperProps {
  label: string;
  /** Decimal string, e.g. "0.25". Never a float. */
  value: Quantity;
  onChange: (value: Quantity) => void;
  /** Unit shown next to the number, e.g. "kg" or "ikat". */
  unit: string;
  step?: Quantity;
  min?: Quantity;
  max?: Quantity;
  className?: string;
}

const stepButton =
  'inline-flex size-14 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-40';

/**
 * +/− buttons around the amount. The amount itself is a spinbutton: arrow keys step,
 * Home/End jump to min/max. Buttons at a limit stay focusable (aria-disabled) so focus never jumps.
 */
export function QuantityStepper({
  label, value, onChange, unit, step = '1', min = '0', max = '9999', className,
}: QuantityStepperProps) {
  const labelId = useId();
  const options = { step, min, max };
  const move = (direction: StepDirection) => {
    if (canStep(value, direction, options)) onChange(stepQuantity(value, direction, options));
  };
  const stepText = formatQuantity(step, unit);
  const valueText = formatQuantity(value, unit);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const actions: Record<string, () => void> = {
      ArrowUp: () => move('up'),
      ArrowRight: () => move('up'),
      ArrowDown: () => move('down'),
      ArrowLeft: () => move('down'),
      Home: () => onChange(toQuantity(parseQuantity(min))),
      End: () => onChange(toQuantity(parseQuantity(max))),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  const downDisabled = !canStep(value, 'down', options);
  const upDisabled = !canStep(value, 'up', options);

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span id={labelId} className="text-base font-semibold">{label}</span>
      <div role="group" aria-labelledby={labelId} className="flex items-center gap-2">
        <button
          type="button"
          className={stepButton}
          aria-label={`Kurangi ${stepText}`}
          aria-disabled={downDisabled || undefined}
          onClick={() => move('down')}
        >
          <Minus aria-hidden className="size-6" />
        </button>
        <div
          role="spinbutton"
          tabIndex={0}
          aria-labelledby={labelId}
          aria-valuetext={valueText}
          onKeyDown={onKeyDown}
          className="flex min-h-14 min-w-0 flex-1 items-center justify-center rounded-lg border-2 border-muted-foreground bg-card px-2 text-2xl font-extrabold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <output aria-live="polite">{valueText}</output>
        </div>
        <button
          type="button"
          className={stepButton}
          aria-label={`Tambah ${stepText}`}
          aria-disabled={upDisabled || undefined}
          onClick={() => move('up')}
        >
          <Plus aria-hidden className="size-6" />
        </button>
      </div>
    </div>
  );
}

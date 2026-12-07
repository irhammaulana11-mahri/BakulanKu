import { parseQuantity, type Quantity } from '@bakulanku/shared';

/** Largest value of DECIMAL(10,3), in thousandths. */
const MAX_THOUSANDTHS = 9_999_999_999n;

export interface StepOptions {
  step: Quantity;
  min: Quantity;
  max: Quantity;
}

export type StepDirection = 'up' | 'down';

/** Integer thousandths back to the shortest decimal string ("0.25", "1"). */
export function toQuantity(thousandths: bigint): Quantity {
  if (thousandths < 0n || thousandths > MAX_THOUSANDTHS) throw new RangeError(`Quantity out of range: ${thousandths}`);
  const whole = thousandths / 1000n;
  const fraction = (thousandths % 1000n).toString().padStart(3, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

/**
 * Moves to the next multiple of `step` in the given direction, clamped to [min, max].
 * All math is on integer thousandths, so 0.1 + 0.2 is exactly 0.3.
 */
export function stepQuantity(value: Quantity, direction: StepDirection, options: StepOptions): Quantity {
  const current = parseQuantity(value);
  const step = parseQuantity(options.step);
  const min = parseQuantity(options.min);
  const max = parseQuantity(options.max);
  if (step === 0n) throw new RangeError('Step must be more than zero');

  const below = (current / step) * step; // largest multiple <= current
  let next = direction === 'up' ? below + step : below === current ? current - step : below;
  if (next > max) next = max;
  if (next < min) next = min;
  return toQuantity(next);
}

export function canStep(value: Quantity, direction: StepDirection, options: StepOptions): boolean {
  const current = parseQuantity(value);
  return direction === 'up' ? current < parseQuantity(options.max) : current > parseQuantity(options.min);
}

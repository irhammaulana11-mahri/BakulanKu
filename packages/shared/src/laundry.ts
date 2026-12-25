export const LAUNDRY_DURATION_MIN_HOURS = 1;
export const LAUNDRY_DURATION_MAX_HOURS = 720;
export const ITEM_PIECE_COUNT_MAX = 9999;

export const LAUNDRY_DURATION_PRESETS = [
  { hours: 6, label: 'Express (6 jam)' },
  { hours: 24, label: 'Kilat (1 hari)' },
  { hours: 48, label: 'Reguler (2 hari)' },
  { hours: 72, label: 'Reguler (3 hari)' },
] as const;

/**
 * Computes the estimated ready timestamp by taking the longest positive service duration (in hours)
 * across all ordered items. Returns `null` when no item specifies a duration.
 */
export function estimateReadyAt(
  baseTime: Date,
  durationHours: readonly (number | null | undefined)[],
): Date | null {
  let maxHours = 0;
  for (const hours of durationHours) {
    if (typeof hours === 'number' && Number.isFinite(hours) && hours >= LAUNDRY_DURATION_MIN_HOURS && hours > maxHours) {
      maxHours = Math.floor(hours);
    }
  }
  if (maxHours <= 0) return null;
  return new Date(baseTime.getTime() + maxHours * 3_600_000);
}

/** A ready time and whether the app worked it out (true) or the buyer asked for it (false). */
export interface ReadyEstimate { at: Date | null; auto: boolean }

/**
 * The ready time after the lines of an order changed. A time the buyer asked for is never touched; one the app worked out is worked out
 * again from the lines that still stand, and is dropped when none of them is a timed service.
 */
export function nextReadyAt(
  current: ReadyEstimate,
  anchor: Date,
  durationHours: readonly (number | null | undefined)[],
): ReadyEstimate {
  if (current.at !== null && !current.auto) return current;
  const at = estimateReadyAt(anchor, durationHours);
  return at === null ? { at: null, auto: false } : { at, auto: true };
}

/** Formats a service duration in hours into a concise Indonesian label (e.g. "6 jam", "3 hari"). */
export function formatDurationHours(hours: number | null | undefined): string | null {
  if (typeof hours !== 'number' || !Number.isFinite(hours) || hours <= 0) return null;
  const rounded = Math.floor(hours);
  if (rounded % 24 === 0) return `${rounded / 24} hari`;
  return `${rounded} jam`;
}

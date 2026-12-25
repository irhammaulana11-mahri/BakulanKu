import { describe, expect, it } from 'vitest';
import {
  estimateReadyAt, nextReadyAt,
  formatDurationHours,
  GOODS_CATEGORIES,
  LAUNDRY_DURATION_PRESETS,
} from '../src';

describe('laundry helpers', () => {
  it('includes jasa_laundry in GOODS_CATEGORIES before lainnya', () => {
    const idx = GOODS_CATEGORIES.indexOf('jasa_laundry');
    expect(idx).toBeGreaterThan(-1);
    expect(idx).toBeLessThan(GOODS_CATEGORIES.indexOf('lainnya'));
  });

  it('provides standard duration presets', () => {
    expect(LAUNDRY_DURATION_PRESETS.map((p) => p.hours)).toEqual([6, 24, 48, 72]);
  });

  it('computes estimateReadyAt using the longest duration among items', () => {
    const base = new Date('2026-12-25T10:00:00.000Z');
    expect(estimateReadyAt(base, [])).toBeNull();
    expect(estimateReadyAt(base, [null, undefined, 0])).toBeNull();

    const one = estimateReadyAt(base, [6]);
    expect(one?.toISOString()).toBe('2026-12-25T16:00:00.000Z');

    const multi = estimateReadyAt(base, [6, null, 72, 24]);
    expect(multi?.toISOString()).toBe('2026-12-28T10:00:00.000Z');
  });

  it('formats duration hours cleanly in Indonesian', () => {
    expect(formatDurationHours(null)).toBeNull();
    expect(formatDurationHours(undefined)).toBeNull();
    expect(formatDurationHours(0)).toBeNull();
    expect(formatDurationHours(6)).toBe('6 jam');
    expect(formatDurationHours(24)).toBe('1 hari');
    expect(formatDurationHours(72)).toBe('3 hari');
    expect(formatDurationHours(30)).toBe('30 jam');
  });
});

describe('nextReadyAt', () => {
  const anchor = new Date('2026-12-10T05:00:00Z');
  const hoursAfter = (hours: number) => new Date(anchor.getTime() + hours * 3_600_000);

  it('recomputes an estimate that was worked out by the app, from the longest active service', () => {
    const earlier = { at: hoursAfter(6), auto: true };
    expect(nextReadyAt(earlier, anchor, [6, 72])).toEqual({ at: hoursAfter(72), auto: true });
    expect(nextReadyAt({ at: hoursAfter(72), auto: true }, anchor, [6])).toEqual({ at: hoursAfter(6), auto: true });
  });

  it('never touches a time the buyer asked for', () => {
    const asked = { at: hoursAfter(2), auto: false };
    expect(nextReadyAt(asked, anchor, [72])).toEqual(asked);
    expect(nextReadyAt(asked, anchor, [])).toEqual(asked);
  });

  it('starts an estimate when there was none, and drops it when no laundry service is left', () => {
    expect(nextReadyAt({ at: null, auto: false }, anchor, [24])).toEqual({ at: hoursAfter(24), auto: true });
    expect(nextReadyAt({ at: hoursAfter(24), auto: true }, anchor, [null, undefined])).toEqual({ at: null, auto: false });
  });
});

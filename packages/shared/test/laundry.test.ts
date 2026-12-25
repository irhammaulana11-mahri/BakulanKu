import { describe, expect, it } from 'vitest';
import {
  estimateReadyAt,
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

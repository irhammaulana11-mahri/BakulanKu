import { describe, expect, it } from 'vitest';
import { differenceLabel, nonCashLabel, shiftTime, validateShiftAmount } from '@/lib/pos/shift';

describe('shift wording', () => {
  it('says whether the count was right, short or over', () => {
    expect(differenceLabel(0)).toBe('Pas');
    expect(differenceLabel(-5_000)).toBe('Kurang Rp5.000');
    expect(differenceLabel(3_000)).toBe('Lebih Rp3.000');
  });

  it('names the money that did not go through the drawer, leaving out zeros', () => {
    expect(nonCashLabel({ qris: 40_000, transfer: 5_000, bon: 15_000 })).toBe('Rp40.000 QRIS · Rp5.000 transfer · Rp15.000 bon baru');
    expect(nonCashLabel({ qris: 0, transfer: 5_000, bon: 0 })).toBe('Rp5.000 transfer');
    expect(nonCashLabel({ qris: 0, transfer: 0, bon: 0 })).toBe('');
  });

  it('shows the hour for today and the day for another day, in Jakarta time', () => {
    const now = new Date('2026-12-25T05:00:00Z');
    expect(shiftTime('2026-12-25T01:15:00Z', now)).toBe('08.15');
    expect(shiftTime('2026-12-24T01:15:00Z', now)).toMatch(/^24 Des.*08\.15$/);
  });

  it('wants an amount, and accepts zero', () => {
    expect(validateShiftAmount(null, 'modal awal').amount).toContain('modal awal');
    expect(validateShiftAmount(0, 'modal awal')).toEqual({});
    expect(validateShiftAmount(125_000, 'modal awal')).toEqual({});
  });
});

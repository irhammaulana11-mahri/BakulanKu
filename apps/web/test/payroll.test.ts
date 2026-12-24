import { describe, expect, it } from 'vitest';
import { defaultPeriod, describeRule, formatDay, parsePercentBp, percentLabel, periodLabel, shiftPeriod } from '../src/lib/payroll';

describe('describeRule', () => {
  it('names the kind with its amount, or the share with where it comes from', () => {
    expect(describeRule({ kind: 'bulanan', amount: 3_000_000, percentBp: null, paidLeave: false, paidSick: true, effectiveFrom: '2026-01-01' })).toBe('Bulanan Rp3.000.000');
    expect(describeRule({ kind: 'harian', amount: 80_000, percentBp: null, paidLeave: false, paidSick: true, effectiveFrom: '2026-01-01' })).toBe('Harian Rp80.000 per hari');
    expect(describeRule({ kind: 'mingguan', amount: 600_000, percentBp: null, paidLeave: false, paidSick: true, effectiveFrom: '2026-01-01' })).toBe('Mingguan Rp600.000');
    expect(describeRule({ kind: 'bagi_hasil', amount: null, percentBp: 500, paidLeave: false, paidSick: true, effectiveFrom: '2026-01-01' })).toBe('Bagi hasil 5% dari omzet');
  });
});

describe('percentLabel', () => {
  it('shows basis points as a percent with a comma', () => {
    expect(percentLabel(500)).toBe('5%');
    expect(percentLabel(250)).toBe('2,5%');
    expect(percentLabel(1)).toBe('0,01%');
    expect(percentLabel(10_000)).toBe('100%');
  });
});

describe('defaultPeriod', () => {
  it('is the last finished month, week, or the seven days before today', () => {
    expect(defaultPeriod('bulanan', '2026-12-07')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(defaultPeriod('bagi_hasil', '2026-01-05')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(defaultPeriod('mingguan', '2026-12-07')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(defaultPeriod('harian', '2026-12-07')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
  });
});

describe('shiftPeriod', () => {
  it('moves a month or a week, and leaves a free range alone', () => {
    expect(shiftPeriod('bulanan', { from: '2026-11-01', to: '2026-11-30' }, -1)).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(shiftPeriod('mingguan', { from: '2026-11-30', to: '2026-12-06' }, 1)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(shiftPeriod('harian', { from: '2026-11-30', to: '2026-12-06' }, 1)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
  });
});

describe('labels', () => {
  it('writes a month by name and a range by its days', () => {
    expect(periodLabel('bulanan', { from: '2026-11-01', to: '2026-11-30' })).toBe('November 2026');
    expect(periodLabel('mingguan', { from: '2026-11-30', to: '2026-12-06' })).toBe('30 Nov sampai 6 Des 2026');
    expect(formatDay('2026-12-07')).toBe('7 Des 2026');
  });
});

describe('parsePercentBp', () => {
  it('reads a share with a comma or a point, and refuses the rest', () => {
    expect(parsePercentBp('5')).toBe(500);
    expect(parsePercentBp('2,5')).toBe(250);
    expect(parsePercentBp('0.01')).toBe(1);
    expect(parsePercentBp('100')).toBe(10_000);
    for (const bad of ['', '0', '101', '-1', 'abc', '1.234', '2,5%']) expect(parsePercentBp(bad), bad).toBeNull();
  });
});

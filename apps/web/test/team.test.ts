import { describe, expect, it } from 'vitest';
import { formatClock, formatWorkDays, monthLabel, shiftMonth, STATUS_LABEL, WEEKDAY_LABEL } from '../src/lib/team';

describe('the words of the team screens', () => {
  it('names every status and weekday in everyday Indonesian', () => {
    expect(STATUS_LABEL).toEqual({ hadir: 'Hadir', izin: 'Izin', sakit: 'Sakit', alpa: 'Alpa', libur: 'Libur' });
    expect(WEEKDAY_LABEL).toEqual({ 1: 'Sen', 2: 'Sel', 3: 'Rab', 4: 'Kam', 5: 'Jum', 6: 'Sab', 7: 'Min' });
  });
});

describe('formatWorkDays', () => {
  it('writes a run of days as a range, and other days one by one', () => {
    expect(formatWorkDays([1, 2, 3, 4, 5, 6])).toBe('Sen sampai Sab');
    expect(formatWorkDays([1, 3, 5])).toBe('Sen, Rab, Jum');
    expect(formatWorkDays([7])).toBe('Min');
    expect(formatWorkDays([1, 2, 3, 4, 5, 6, 7])).toBe('Setiap hari');
  });
  it('does not mind the order the days come in, and a run of two is not a range', () => {
    expect(formatWorkDays([6, 1, 3, 2, 5, 4])).toBe('Sen sampai Sab');
    expect(formatWorkDays([2, 1])).toBe('Sen, Sel');
    expect(formatWorkDays([1, 2, 4, 5, 6])).toBe('Sen, Sel, Kam sampai Sab');
  });
});

describe('months', () => {
  it('moves by months across the turn of the year', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-03', -3)).toBe('2025-12');
    expect(shiftMonth('2026-12', 0)).toBe('2026-12');
  });
  it('names a month in Indonesian', () => {
    expect(monthLabel('2026-12')).toBe('Desember 2026');
    expect(monthLabel('2027-01')).toBe('Januari 2027');
  });
});

describe('formatClock', () => {
  it('shows the time in the stall’s own time zone, with a dot as Indonesians write it', () => {
    expect(formatClock('2026-12-24T18:30:00.000Z', 'Asia/Jakarta')).toBe('01.30');
    expect(formatClock('2026-12-24T18:30:00.000Z', 'Asia/Makassar')).toBe('02.30');
  });
  it('shows a dash when there is no time', () => {
    expect(formatClock(null, 'Asia/Jakarta')).toBe('—');
  });
});

import { describe, expect, it } from 'vitest';
import { computePayslip, monthRange, scheduledDates, weekRange, type PayDay, type PayRule } from '../src';

const rule = (extra: Partial<PayRule>): PayRule => ({ kind: 'bulanan', amount: null, percentBp: null, paidLeave: false, paidSick: true, ...extra });
const days = (statuses: Record<string, number>, total?: number): PayDay[] => {
  const list: PayDay[] = [];
  for (const [status, count] of Object.entries(statuses)) {
    for (let i = 0; i < count; i += 1) list.push({ date: `2026-12-${String(list.length + 1).padStart(2, '0')}`, status: status === 'null' ? null : status as PayDay['status'] });
  }
  while (total !== undefined && list.length < total) list.push({ date: `2026-12-${String(list.length + 1).padStart(2, '0')}`, status: 'hadir' });
  return list;
};
const input = (r: PayRule, d: PayDay[], extra: object = {}) => ({ rule: r, days: d, revenue: 0, lines: [], advanceDeduction: 0, advanceBalance: 0, ...extra });

describe('daily pay', () => {
  it('pays the rate for present days and paid sick days, not for unpaid leave or alpa', () => {
    const slip = computePayslip(input(rule({ kind: 'harian', amount: 80_000 }), days({ hadir: 5, sakit: 1, izin: 1, alpa: 1 })));
    expect(slip.base).toBe(480_000);
    expect(slip.absenceDeduction).toBe(0);
    expect(slip.total).toBe(480_000);
    expect(slip.unpaidDays).toBe(2);
  });
  it('pays nothing when no day is paid', () => {
    expect(computePayslip(input(rule({ kind: 'harian', amount: 80_000 }), days({ alpa: 3 }))).total).toBe(0);
  });
});

describe('monthly and weekly pay', () => {
  it('takes floor(base / scheduled days) for every unpaid day', () => {
    const slip = computePayslip(input(rule({ amount: 3_000_000 }), days({ alpa: 2, izin: 1 }, 26)));
    expect(slip.counts.scheduled).toBe(26);
    expect(slip.absenceDeduction).toBe(3 * 115_384);
    expect(slip.total).toBe(3_000_000 - 346_152);
  });
  it('does not count a libur day as scheduled', () => {
    const slip = computePayslip(input(rule({ amount: 3_000_000 }), days({ libur: 1, alpa: 1 }, 26)));
    expect(slip.counts.scheduled).toBe(25);
    expect(slip.absenceDeduction).toBe(120_000);
  });
  it('does not deduct a day nobody recorded, and says so', () => {
    const slip = computePayslip(input(rule({ amount: 600_000, kind: 'mingguan' }), days({ null: 2 }, 6)));
    expect(slip.absenceDeduction).toBe(0);
    expect(slip.counts.unrecorded).toBe(2);
    expect(slip.warnings).toContain('2 hari belum dicatat');
  });
  it('pays unpaid leave and sick days when the rule says so', () => {
    const slip = computePayslip(input(rule({ amount: 600_000, kind: 'mingguan', paidLeave: true, paidSick: false }), days({ izin: 1, sakit: 1 }, 6)));
    expect(slip.unpaidDays).toBe(1);
    expect(slip.absenceDeduction).toBe(100_000);
  });
});

describe('profit share', () => {
  it('takes the share of revenue rounded down and no automatic absence deduction', () => {
    const slip = computePayslip(input(rule({ kind: 'bagi_hasil', percentBp: 500 }), days({ alpa: 3 }, 26), { revenue: 7_654_321 }));
    expect(slip.base).toBe(382_716);
    expect(slip.absenceDeduction).toBe(0);
    expect(slip.total).toBe(382_716);
  });
  it('does not lose precision on a very large revenue', () => {
    const slip = computePayslip(input(rule({ kind: 'bagi_hasil', percentBp: 9_999 }), [], { revenue: 9_007_199_254_740_000 }));
    expect(slip.base).toBe(Number((9_007_199_254_740_000n * 9_999n) / 10_000n));
  });
});

describe('lines and advances', () => {
  it('adds bonus and overtime and subtracts a manual deduction', () => {
    const slip = computePayslip(input(rule({ kind: 'harian', amount: 100_000 }), days({ hadir: 2 }), {
      lines: [{ kind: 'bonus', label: 'Ramai', amount: 50_000 }, { kind: 'lembur', label: 'Malam', amount: 30_000 }, { kind: 'potongan', label: 'Timbangan', amount: 20_000 }],
    }));
    expect(slip).toMatchObject({ additions: 80_000, manualDeductions: 20_000, total: 260_000 });
  });
  it('limits the advance to the balance, then to what is left to pay, and never goes below zero', () => {
    const base = input(rule({ kind: 'harian', amount: 100_000 }), days({ hadir: 2 }));
    expect(computePayslip({ ...base, advanceDeduction: 200_000, advanceBalance: 150_000 })).toMatchObject({ advanceDeduction: 150_000, total: 50_000 });
    expect(computePayslip({ ...base, advanceDeduction: 500_000, advanceBalance: 500_000 })).toMatchObject({ advanceDeduction: 200_000, total: 0 });
  });
});

describe('periods', () => {
  it('lists the scheduled dates of December 2026 for Monday to Saturday as 27 (four Sundays out)', () => {
    expect(scheduledDates([1, 2, 3, 4, 5, 6], '2026-12-01', '2026-12-31')).toHaveLength(27);
  });
  it('finds the Monday to Sunday week of a date', () => {
    expect(weekRange('2026-12-24')).toEqual({ from: '2026-12-21', to: '2026-12-27' });
    expect(weekRange('2026-12-27')).toEqual({ from: '2026-12-21', to: '2026-12-27' });
  });
  it('finds the first and last day of a month, leap years included', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2028-02').to).toBe('2028-02-29');
  });
});

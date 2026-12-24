/** Pay of one worker for one period, in whole rupiah. Pure: the same days, rule and lines always give the same slip. */
import type { ATTENDANCE_STATUSES, PAY_KINDS } from './constants';
import type { Rupiah } from './money';

export type PayKind = (typeof PAY_KINDS)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export interface PayRule { kind: PayKind; amount: Rupiah | null; percentBp: number | null; paidLeave: boolean; paidSick: boolean }
/** A scheduled working day of the period; `null` means nobody recorded it. */
export interface PayDay { date: string; status: AttendanceStatus | null }
export interface PayLine { kind: 'bonus' | 'lembur' | 'potongan'; label: string; amount: Rupiah }
export interface PayslipInput { rule: PayRule; days: PayDay[]; revenue: Rupiah; lines: PayLine[]; advanceDeduction: Rupiah; advanceBalance: Rupiah }
export interface Payslip {
  base: Rupiah; absenceDeduction: Rupiah; additions: Rupiah; manualDeductions: Rupiah; advanceDeduction: Rupiah; total: Rupiah;
  counts: Record<AttendanceStatus | 'unrecorded' | 'scheduled', number>; unpaidDays: number; warnings: string[];
}

const DAY = 86_400_000;
const parse = (date: string) => Date.parse(`${date}T00:00:00Z`);
const format = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const isoWeekday = (ms: number) => ((new Date(ms).getUTCDay() + 6) % 7) + 1;

/** Dates from `from` to `to` (both included) that fall on one of the ISO weekdays (1 = Monday ... 7 = Sunday). */
export function scheduledDates(workDays: readonly number[], from: string, to: string): string[] {
  const dates: string[] = [];
  for (let ms = parse(from); ms <= parse(to); ms += DAY) if (workDays.includes(isoWeekday(ms))) dates.push(format(ms));
  return dates;
}

export function weekRange(date: string): { from: string; to: string } {
  const ms = parse(date);
  const monday = ms - (isoWeekday(ms) - 1) * DAY;
  return { from: format(monday), to: format(monday + 6 * DAY) };
}

export function monthRange(month: string): { from: string; to: string } {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return { from: `${month}-01`, to: format(Date.UTC(year, number, 0)) };
}

export function computePayslip({ rule, days, revenue, lines, advanceDeduction, advanceBalance }: PayslipInput): Payslip {
  const counts = { hadir: 0, izin: 0, sakit: 0, alpa: 0, libur: 0, unrecorded: 0, scheduled: 0 };
  for (const day of days) {
    if (day.status === null) counts.unrecorded += 1;
    else counts[day.status] += 1;
  }
  counts.scheduled = days.length - counts.libur;
  const paidDays = counts.hadir + (rule.paidLeave ? counts.izin : 0) + (rule.paidSick ? counts.sakit : 0);
  const unpaidDays = counts.alpa + (rule.paidLeave ? 0 : counts.izin) + (rule.paidSick ? 0 : counts.sakit);

  let base: Rupiah;
  let absenceDeduction = 0;
  if (rule.kind === 'harian') {
    base = (rule.amount ?? 0) * paidDays;
  } else if (rule.kind === 'bagi_hasil') {
    base = Number((BigInt(Math.max(0, revenue)) * BigInt(rule.percentBp ?? 0)) / 10_000n);
  } else {
    base = rule.amount ?? 0;
    if (counts.scheduled > 0) absenceDeduction = Math.floor(base / counts.scheduled) * unpaidDays;
  }

  const sum = (kinds: PayLine['kind'][]) => lines.filter((line) => kinds.includes(line.kind)).reduce((total, line) => total + line.amount, 0);
  const additions = sum(['bonus', 'lembur']);
  const manualDeductions = sum(['potongan']);
  const beforeAdvance = Math.max(0, base - absenceDeduction + additions - manualDeductions);
  const advance = Math.min(advanceDeduction, advanceBalance, beforeAdvance);

  const warnings = counts.unrecorded > 0 ? [`${counts.unrecorded} hari belum dicatat`] : [];
  return { base, absenceDeduction, additions, manualDeductions, advanceDeduction: advance, total: beforeAdvance - advance, counts, unpaidDays, warnings };
}

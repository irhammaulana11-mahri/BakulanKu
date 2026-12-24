import { formatRupiah, monthRange, weekRange, type apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';
import { monthLabel, shiftMonth } from './team';

export type PayRule = z.infer<typeof apiSchema.payRule>;
export type PayKind = PayRule['kind'];
export interface Period { from: string; to: string }

export const PAY_KIND_LABEL: Record<PayKind, string> = { harian: 'Harian', mingguan: 'Mingguan', bulanan: 'Bulanan', bagi_hasil: 'Bagi hasil' };
export const LINE_KIND_LABEL = { gaji_pokok: 'Gaji pokok', potongan_absen: 'Potongan tidak masuk', bonus: 'Bonus', lembur: 'Lembur', potongan: 'Potongan lain', kasbon: 'Cicilan kasbon' } as const;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAY = 86_400_000;
const parse = (date: string) => Date.parse(`${date}T00:00:00Z`);
const format = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Basis points as a percent: 500 is "5%", 250 is "2,5%". */
export function percentLabel(bp: number): string {
  const whole = Math.floor(bp / 100);
  const rest = bp % 100;
  if (rest === 0) return `${whole}%`;
  return `${whole},${String(rest).padStart(2, '0').replace(/0$/, '')}%`;
}

export function describeRule(rule: PayRule): string {
  if (rule.kind === 'bagi_hasil') return `Bagi hasil ${percentLabel(rule.percentBp ?? 0)} dari omzet`;
  const amount = formatRupiah(rule.amount ?? 0);
  return rule.kind === 'harian' ? `Harian ${amount} per hari` : `${PAY_KIND_LABEL[rule.kind]} ${amount}`;
}

/** The last period that has finished: a month or a week for those kinds, the seven days before today otherwise. */
export function defaultPeriod(kind: PayKind, today: string): Period {
  if (kind === 'bulanan' || kind === 'bagi_hasil') return monthRange(shiftMonth(today.slice(0, 7), -1));
  const thisWeek = weekRange(today);
  const lastMonday = parse(thisWeek.from) - 7 * DAY;
  if (kind === 'mingguan') return { from: format(lastMonday), to: format(lastMonday + 6 * DAY) };
  return { from: format(parse(today) - 7 * DAY), to: format(parse(today) - DAY) };
}

/** Months and weeks step; a free range (daily pay, profit share chosen by days) does not. */
export function shiftPeriod(kind: PayKind, period: Period, delta: 1 | -1): Period {
  if (kind === 'bulanan') return monthRange(shiftMonth(period.from.slice(0, 7), delta));
  if (kind === 'mingguan') return weekRange(format(parse(period.from) + delta * 7 * DAY));
  return period;
}

export function formatDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return `${day} ${SHORT_MONTHS[month - 1]} ${year}`;
}

export function periodLabel(kind: PayKind, period: Period): string {
  if (kind === 'bulanan') return monthLabel(period.from.slice(0, 7));
  const [from, to] = [formatDay(period.from), formatDay(period.to)];
  const sameYear = period.from.slice(0, 4) === period.to.slice(0, 4);
  return `${sameYear ? from.replace(/ \d{4}$/, '') : from} sampai ${to}`;
}

/** "2,5" or "2.5" as basis points (250). Null when it is not a share between 0 and 100 with at most two decimals. */
export function parsePercentBp(text: string): number | null {
  const clean = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return null;
  const bp = Math.round(Number(clean) * 100);
  return bp >= 1 && bp <= 10_000 ? bp : null;
}

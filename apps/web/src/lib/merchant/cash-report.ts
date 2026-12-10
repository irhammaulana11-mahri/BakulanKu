import type { ResponseOf } from '@/lib/api';
import { shiftIsoDate } from './cash';

export type CashReport = ResponseOf<'getCashReport'>;
export type ReportPeriod = 'bulan_ini' | 'tujuh_hari' | 'bulan_lalu';

export const REPORT_PERIODS: readonly { value: ReportPeriod; label: string }[] = [
  { value: 'bulan_ini', label: 'Bulan ini' },
  { value: 'tujuh_hari', label: '7 hari terakhir' },
  { value: 'bulan_lalu', label: 'Bulan lalu' },
];

/** The days a period covers, counted in the store's own calendar (`today` comes from the store's time zone). */
export function periodRange(period: ReportPeriod, today: string): { from: string; to: string } {
  const monthStart = `${today.slice(0, 8)}01`;
  if (period === 'bulan_ini') return { from: monthStart, to: today };
  if (period === 'tujuh_hari') return { from: shiftIsoDate(today, -6), to: today };
  const lastDay = shiftIsoDate(monthStart, -1);
  return { from: `${lastDay.slice(0, 8)}01`, to: lastDay };
}

export function formatReportRange(from: string, to: string): string {
  const format = (isoDate: string) => {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y!, m! - 1, d!)));
  };
  return from === to ? format(from) : `${format(from)} sampai ${format(to)}`;
}

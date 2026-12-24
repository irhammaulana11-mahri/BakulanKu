import type { ATTENDANCE_STATUSES } from '@bakulanku/shared';

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const STATUS_LABEL: Record<AttendanceStatus, string> = { hadir: 'Hadir', izin: 'Izin', sakit: 'Sakit', alpa: 'Alpa', libur: 'Libur' };
/** ISO weekdays: 1 is Monday, 7 is Sunday. */
export const WEEKDAY_LABEL: Record<number, string> = { 1: 'Sen', 2: 'Sel', 3: 'Rab', 4: 'Kam', 5: 'Jum', 6: 'Sab', 7: 'Min' };
const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** "Sen sampai Sab" for a run of three days or more, single days otherwise, "Setiap hari" for all seven. */
export function formatWorkDays(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return 'Setiap hari';
  const parts: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j += 1;
    const run = j - i + 1;
    if (run >= 3) parts.push(`${WEEKDAY_LABEL[sorted[i]!]} sampai ${WEEKDAY_LABEL[sorted[j]!]}`);
    else for (let k = i; k <= j; k += 1) parts.push(WEEKDAY_LABEL[sorted[k]!]!);
    i = j + 1;
  }
  return parts.join(', ');
}

/** "2026-12" moved by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const index = year * 12 + (number - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return `${MONTH_NAMES[number - 1]} ${year}`;
}

/** "07.30" in the stall's own time zone, or a dash when nothing was written. */
export function formatClock(iso: string | null, timeZone: string): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(new Date(iso)).replace(':', '.');
}

import { formatRupiah } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';

export type Shift = ResponseOf<'getCurrentShift'>['shift'] & object;

/** What the count came to against what the system expected: "Pas", "Kurang Rp5.000" or "Lebih Rp3.000". */
export function differenceLabel(difference: number): string {
  if (difference === 0) return 'Pas';
  return difference < 0 ? `Kurang ${formatRupiah(-difference)}` : `Lebih ${formatRupiah(difference)}`;
}

/** "Rp40.000 QRIS · Rp5.000 transfer · Rp15.000 bon baru", leaving out what is zero; empty when nothing came in without the drawer. */
export function nonCashLabel(nonCash: { qris: number; transfer: number; bon: number }): string {
  return [
    nonCash.qris !== 0 && `${formatRupiah(nonCash.qris)} QRIS`,
    nonCash.transfer !== 0 && `${formatRupiah(nonCash.transfer)} transfer`,
    nonCash.bon !== 0 && `${formatRupiah(nonCash.bon)} bon baru`,
  ].filter(Boolean).join(' · ');
}

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' });
const dayAndClock = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' });

/** "08.15" for a time today, "24 Des, 08.15" for another day. `now` is only for the comparison. */
export function shiftTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  const sameDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(at) === new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
  return (sameDay ? clock : dayAndClock).format(at).replace(/:/g, '.');
}

export interface ShiftFormErrors { amount?: string }

export function validateShiftAmount(amount: number | null, label: string): ShiftFormErrors {
  if (amount === null) return { amount: `Isi ${label}. Isi 0 kalau laci kosong.` };
  return {};
}

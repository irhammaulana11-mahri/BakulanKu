import { apiSchema } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';
import type { z } from 'zod';

export type Settings = ResponseOf<'getSettings'>;
export type SettingsBody = z.input<typeof apiSchema.storeSettingsBody>;

export const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

export interface SettingsForm {
  acceptsOnlineOrders: boolean;
  autoAccept: boolean;
  /** Shown in the public search of stalls. */
  searchable: boolean;
  /** A daily WhatsApp note about goods that are empty or low. */
  lowStockDigest: boolean;
  showHours: boolean;
  open: string;
  close: string;
  /** 1 is Monday, 7 is Sunday. */
  days: number[];
}

export function settingsForm({ acceptsOnlineOrders, autoAccept, searchable, lowStockDigest, openingHours }: Settings): SettingsForm {
  return {
    acceptsOnlineOrders, autoAccept, searchable, lowStockDigest, showHours: openingHours !== null,
    open: openingHours?.open ?? '06:00', close: openingHours?.close ?? '13:00',
    days: openingHours?.days ?? [1, 2, 3, 4, 5, 6],
  };
}

export function settingsBody(form: SettingsForm): { body: SettingsBody } | { error: string } {
  const { acceptsOnlineOrders, autoAccept, searchable, lowStockDigest, showHours, open, close, days } = form;
  if (!showHours) return { body: { acceptsOnlineOrders, autoAccept, searchable, lowStockDigest, openingHours: null } };
  if (!open || !close) return { error: 'Isi jam buka dan jam tutup' };
  const hours = apiSchema.openingHoursInput.safeParse({ open, close, days: [...days].sort((a, b) => a - b) });
  if (!hours.success) return { error: hours.error.issues[0]!.message };
  return { body: { acceptsOnlineOrders, autoAccept, searchable, lowStockDigest, openingHours: hours.data } };
}

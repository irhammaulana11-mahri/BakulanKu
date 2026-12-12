import { phoneSchema } from '@bakulanku/shared';
import { buildOrderStatusHref } from './order-status';

/** The code as people write it: with or without "BK-", any case, spaces or dashes inside. "bk 7k3m9q" → "BK-7K3M9Q". */
export function normalizeOrderCode(input: string): string {
  const letters = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = letters.startsWith('BK') ? letters.slice(2) : letters;
  return `BK-${body}`;
}

export interface TrackForm { code: string; phone: string }
export interface TrackErrors { code?: string; phone?: string }

/** A code is BK- and six characters without 0, 1, I, L and O: a typo of those is caught here, before anything is sent. */
export function trackErrors(form: TrackForm): TrackErrors {
  return {
    ...(/^BK-[A-HJ-KM-NP-Z2-9]{6}$/.test(normalizeOrderCode(form.code)) ? {} : { code: 'Kode pesanan terdiri dari 6 huruf dan angka, contoh BK-7K3M9Q.' }),
    ...(phoneSchema.safeParse(form.phone).success ? {} : { phone: 'Isi nomor WhatsApp yang dipakai saat memesan, contoh 0812 3456 7890.' }),
  };
}

export const trackBody = (form: TrackForm) => ({ code: normalizeOrderCode(form.code), phone: form.phone });

/** Where the buyer goes once the order is found: the same link that came on WhatsApp. */
export const trackedHref = (found: { orderId: string; trackingToken: string }) => buildOrderStatusHref(found.orderId, found.trackingToken);

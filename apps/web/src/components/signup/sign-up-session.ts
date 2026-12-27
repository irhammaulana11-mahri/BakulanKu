import { ApiError, type ResponseOf } from '@/lib/api';

/**
 * Only the random registration id is kept, and only for this tab: a cheap phone may reload the page
 * while the person reads the code in WhatsApp. No name, number or code is stored.
 */
const KEY = 'bakulanku:pendaftaran';
export const stored = {
  get: () => {
    try { return sessionStorage.getItem(KEY); } catch { return null; }
  },
  set: (id: string) => {
    try { sessionStorage.setItem(KEY, id); } catch { /* private mode: only the reload recovery is lost */ }
  },
  clear: () => {
    try { sessionStorage.removeItem(KEY); } catch { /* see above */ }
  },
};

export type Status = ResponseOf<'getRegistration'>;
export type View =
  | { step: 'form' }
  | { step: 'photo'; id: string; phone?: string; error?: string }
  | { step: 'code'; id: string; wait: number; phone?: string; error?: string }
  | { step: 'status'; id: string; registration: Status }
  | { step: 'taken'; message: string }
  | { step: 'failed'; id: string; error: unknown };

export function waitFromRateLimit(error: ApiError): number {
  if (error.retryAfterSeconds && error.retryAfterSeconds > 0) return error.retryAfterSeconds;
  const match = /(\d+)\s*detik/i.exec(error.message);
  if (match) {
    const seconds = Number(match[1]);
    if (Number.isFinite(seconds) && seconds > 0) return seconds;
  }
  return 45;
}

export const STEPS = {
  form: [1, 'Data lapak'],
  photo: [2, 'Foto lapak'],
  code: [3, 'Kode WhatsApp'],
  status: [4, 'Status pendaftaran'],
} as const;

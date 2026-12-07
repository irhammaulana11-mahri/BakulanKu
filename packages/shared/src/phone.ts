import { z } from 'zod';

const E164_ID = /^\+628\d{7,12}$/;

/** Normalizes Indonesian mobile numbers to +62 form. Returns the input digits if unrecognised. */
export function normalizePhone(input: string): string {
  const compact = input.replace(/[\s().-]/g, '');
  if (compact.startsWith('08')) return `+62${compact.slice(1)}`;
  if (compact.startsWith('628')) return `+${compact}`;
  return compact;
}

export const phoneSchema = z
  .string()
  .max(30)
  .transform(normalizePhone)
  .pipe(z.string().regex(E164_ID, 'Nomor WhatsApp tidak valid'));

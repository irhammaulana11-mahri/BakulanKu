import { apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';

export const EMPTY_FORM = { name: '', phone: '', storeName: '', marketId: '', goodsCategory: '', referralCode: '' };

export type FormValues = typeof EMPTY_FORM;
export type FormErrors = Partial<Record<keyof FormValues, string>>;
export type RegistrationBody = z.output<typeof apiSchema.registrationBody>;

const MESSAGES: Record<keyof FormValues, string> = {
  name: 'Isi nama Anda, minimal 2 huruf.',
  phone: 'Isi nomor WhatsApp yang benar, contoh 0812 3456 7890.',
  storeName: 'Isi nama toko, minimal 2 huruf.',
  marketId: 'Pilih pasar tempat Anda berjualan.',
  goodsCategory: 'Pilih jenis dagangan.',
  referralCode: 'Kode referral paling panjang 20 huruf.',
};

/** The contract decides what is valid; this only puts its refusals into words, per field. */
export function checkRegistration(values: FormValues): { body: RegistrationBody; errors?: never } | { errors: FormErrors; body?: never } {
  const { referralCode, ...rest } = values;
  const parsed = apiSchema.registrationBody.safeParse(referralCode.trim() ? { ...rest, referralCode } : rest);
  if (parsed.success) return { body: parsed.data };
  return {
    errors: Object.fromEntries(parsed.error.issues.map((issue) => {
      const field = issue.path[0] as keyof FormValues;
      return [field, MESSAGES[field]];
    })),
  };
}

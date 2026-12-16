import { apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';
import { ApiError } from '@/lib/api';

/** Sentinel value in the market dropdown when the merchant's market is not yet listed. */
export const OTHER_MARKET = '__other__';

export const EMPTY_FORM = {
  name: '',
  phone: '',
  storeName: '',
  marketId: '',
  customMarketName: '',
  customMarketCity: '',
  stall: '',
  goodsCategory: '',
  referralCode: '',
  location: null as { latitude: number; longitude: number } | null,
};

export type FormValues = typeof EMPTY_FORM;
export type FormErrors = Partial<Record<keyof FormValues, string>>;

export type RegistrationBody = z.output<typeof apiSchema.registrationBody>;

const MESSAGES: Record<Exclude<keyof FormValues, 'location'>, string> = {
  name: 'Isi nama Anda, minimal 2 huruf.',
  phone: 'Isi nomor WhatsApp yang benar, contoh 0812 3456 7890.',
  storeName: 'Isi nama toko, minimal 2 huruf.',
  marketId: 'Pilih lokasi tempat Anda berjualan.',
  customMarketName: 'Isi nama lokasi, minimal 2 huruf.',
  customMarketCity: 'Isi nama kota atau kabupaten, minimal 2 huruf.',
  stall: 'Isi patokan atau nomor lapak Anda, maksimal 40 huruf.',
  goodsCategory: 'Pilih jenis dagangan.',
  referralCode: 'Kode referral paling panjang 20 huruf.',
};

/** The contract decides what is valid; this picks the part of it that matches the choice and puts its refusals into words, per field. */
export function checkRegistration(values: FormValues): { body: RegistrationBody; errors?: never } | { errors: FormErrors; body?: never } {
  const { referralCode, customMarketName, customMarketCity, marketId, location, ...rest } = values;
  const common = {
    ...rest,
    ...(referralCode.trim() ? { referralCode } : {}),
    ...(location ? { location } : {}),
  };
  const parsed = marketId === OTHER_MARKET
    ? apiSchema.registrationByCustomMarket.safeParse({ ...common, customMarketName, customMarketCity })
    : apiSchema.registrationByMarketId.safeParse({ ...common, marketId });
  if (parsed.success) return { body: parsed.data };
  return {
    errors: Object.fromEntries(parsed.error.issues.map((issue) => {
      const field = issue.path[0] as keyof FormValues;
      return [field, field === 'location' ? 'Titik lokasi tidak valid.' : MESSAGES[field]];
    })),
  };
}

/** Returns the API message for a duplicate store name (`nama_toko_dipakai`), so forms can show it under the name field. */
export function storeNameErrorMessage(failure: unknown): string | undefined {
  return failure instanceof ApiError && failure.code === 'nama_toko_dipakai' ? failure.message : undefined;
}

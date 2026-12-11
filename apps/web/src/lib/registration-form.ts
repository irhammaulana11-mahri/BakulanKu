import { apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';

/** Sentinel value in the market dropdown when the merchant's market is not yet listed. */
export const OTHER_MARKET = '__other__';
const PLACEHOLDER_MARKET_ID = '00000000-0000-4000-8000-000000000000';

export const EMPTY_FORM = {
  name: '',
  phone: '',
  storeName: '',
  marketId: '',
  customMarketName: '',
  customMarketCity: '',
  goodsCategory: '',
  referralCode: '',
};

export type FormValues = typeof EMPTY_FORM;
export type FormErrors = Partial<Record<keyof FormValues, string>>;

type BaseRegistration = Omit<z.output<typeof apiSchema.registrationBody>, 'marketId'>;
export type RegistrationBody = BaseRegistration & (
  | { marketId: string; customMarketName?: never; customMarketCity?: never }
  | { marketId?: never; customMarketName: string; customMarketCity: string }
);

const MESSAGES: Record<keyof FormValues, string> = {
  name: 'Isi nama Anda, minimal 2 huruf.',
  phone: 'Isi nomor WhatsApp yang benar, contoh 0812 3456 7890.',
  storeName: 'Isi nama toko, minimal 2 huruf.',
  marketId: 'Pilih pasar tempat Anda berjualan.',
  customMarketName: 'Isi nama pasar, minimal 2 huruf.',
  customMarketCity: 'Isi nama kota atau kabupaten, minimal 2 huruf.',
  goodsCategory: 'Pilih jenis dagangan.',
  referralCode: 'Kode referral paling panjang 20 huruf.',
};

const isValidCustomText = (value: string) => value.length >= 2 && value.length <= 80;

/** The contract decides what is valid; this only puts its refusals into words, per field. */
export function checkRegistration(values: FormValues): { body: RegistrationBody; errors?: never } | { errors: FormErrors; body?: never } {
  const { referralCode, customMarketName, customMarketCity, ...rest } = values;
  const isOther = values.marketId === OTHER_MARKET;
  const payload = {
    ...rest,
    marketId: isOther ? PLACEHOLDER_MARKET_ID : values.marketId,
    ...(referralCode.trim() ? { referralCode } : {}),
  };
  const parsed = apiSchema.registrationBody.safeParse(payload);
  const errors: FormErrors = parsed.success
    ? {}
    : Object.fromEntries(parsed.error.issues.map((issue) => {
      const field = issue.path[0] as keyof FormValues;
      return [field, MESSAGES[field]];
    }));

  const marketName = customMarketName.trim();
  const marketCity = customMarketCity.trim();
  if (isOther) {
    if (!isValidCustomText(marketName)) errors.customMarketName = MESSAGES.customMarketName;
    if (!isValidCustomText(marketCity)) errors.customMarketCity = MESSAGES.customMarketCity;
  }

  if (Object.keys(errors).length > 0 || !parsed.success) return { errors };
  if (isOther) {
    const { name, phone, storeName, goodsCategory, referralCode: code } = parsed.data;
    return {
      body: {
        name,
        phone,
        storeName,
        goodsCategory,
        ...(code ? { referralCode: code } : {}),
        customMarketName: marketName,
        customMarketCity: marketCity,
      },
    };
  }
  return { body: parsed.data };
}

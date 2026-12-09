import { apiSchema } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';

export type BankAccount = ResponseOf<'getBankAccount'>;
export type BankBody = RequestInput<'changeBankAccount'>['body'];

export interface BankForm {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export const emptyBankForm: BankForm = { bankName: '', accountNumber: '', accountHolder: '' };

/** The old number is never sent to the app whole, so the person types the whole number again to change it. */
export const formOf = (account: BankAccount): BankForm => ({
  bankName: account.bankName ?? '', accountNumber: '', accountHolder: account.accountHolder ?? '',
});

/** People type or paste numbers with spaces and hyphens: those are dropped, nothing else. */
export const cleanNumber = (value: string) => value.replace(/[\s-]/g, '');

export function bankBody(form: BankForm): { body: BankBody } | { error: string } {
  const number = cleanNumber(form.accountNumber);
  const holder = form.accountHolder.trim();
  if (!form.bankName) return { error: 'Pilih bank' };
  if (!number) return { error: 'Isi nomor rekening' };
  if (!/^[0-9]+$/.test(number)) return { error: 'Nomor rekening hanya boleh angka' };
  if (number.length < 6 || number.length > 20) return { error: 'Nomor rekening 6 sampai 20 angka' };
  if (!holder) return { error: 'Isi nama pemilik rekening' };
  if (holder.length < 2) return { error: 'Nama pemilik rekening terlalu pendek' };
  const body = apiSchema.bankAccountBody.safeParse({ bankName: form.bankName, accountNumber: number, accountHolder: holder });
  return body.success ? { body: body.data } : { error: 'Data rekening belum benar. Periksa lagi.' };
}

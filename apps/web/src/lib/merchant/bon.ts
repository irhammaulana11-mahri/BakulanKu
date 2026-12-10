import { normalizePhone, phoneSchema } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';

export type Customer = ResponseOf<'listCustomers'>['items'][number];
export type CreditEntry = ResponseOf<'listCreditEntries'>['items'][number];
export type CustomerBody = RequestInput<'addCustomer'>['body'];

export interface CustomerForm { name: string; phone: string; creditLimit: number | null }
export interface CustomerErrors { name?: string; phone?: string; creditLimit?: string }

export function validateCustomer(form: CustomerForm): CustomerErrors {
  const errors: CustomerErrors = {};
  if (!form.name.trim()) errors.name = 'Isi nama pelanggan.';
  else if (form.name.trim().length > 100) errors.name = 'Nama terlalu panjang (paling banyak 100 huruf).';
  if (form.phone.trim() && !phoneSchema.safeParse(form.phone).success) errors.phone = 'Nomor WhatsApp tidak valid. Contoh: 081234567890.';
  if (form.creditLimit !== null && form.creditLimit < 1) errors.creditLimit = 'Batas bon harus lebih dari nol, atau kosongkan.';
  return errors;
}

export const hasCustomerErrors = (errors: CustomerErrors) => Object.keys(errors).length > 0;

/** The number is optional: without it the customer simply gets no reminders. */
export function buildCustomerBody(form: CustomerForm): CustomerBody {
  return {
    name: form.name.trim(),
    ...(form.phone.trim() ? { phone: normalizePhone(form.phone.trim()) } : {}),
    ...(form.creditLimit !== null ? { creditLimit: form.creditLimit } : {}),
  };
}

export type AmountCheck = { ok: true } | { ok: false; error: string };

/** What can be typed as a new bon or a payment. `max` is the room left (limit minus balance) or the balance owed. */
export function checkAmount(amount: number | null, max: number | null, overMessage: string): AmountCheck {
  if (amount === null || amount < 1) return { ok: false, error: 'Isi jumlah uang.' };
  if (max !== null && amount > max) return { ok: false, error: overMessage };
  return { ok: true };
}

/** How much more bon the customer may take; null when there is no limit. */
export const roomLeft = (customer: Pick<Customer, 'creditLimit' | 'balance'>) =>
  customer.creditLimit === null ? null : Math.max(0, customer.creditLimit - customer.balance);

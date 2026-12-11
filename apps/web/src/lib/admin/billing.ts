/** W-07d stage 3b-3: forms of the admin for invoices, prices and the platform account. Pure, so they can be tested without a screen. */
import { BILLING_CYCLES, PAID_PLANS, formatRupiah } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';
import { bankBody, type BankForm } from '@/lib/store/bank-account';

type Cycle = (typeof BILLING_CYCLES)[number];
type Paid = (typeof PAID_PLANS)[number];
export type PriceList = ResponseOf<'getPlanPrices'>;

/** A ticket number and a reason go with every change, like a support access. */
export interface Why { ticket: string; reason: string }
export const whyErrors = (why: Why): { ticket?: string; reason?: string } => ({
  ...(why.ticket.trim() ? {} : { ticket: 'Isi nomor tiket' }),
  ...(why.reason.trim().length >= 5 ? {} : { reason: 'Tulis alasan, minimal 5 huruf' }),
});
/**
 * A ticket number to start from, so the admin is not left with an empty box: `TKT-` + the day + four digits.
 * It is only a suggestion; the admin replaces it with the number of the real request (WhatsApp, email, ticket tool).
 */
export const suggestTicket = (now: Date = new Date(), random: () => number = Math.random): string => {
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `TKT-${day}-${String(Math.floor(random() * 10_000)).padStart(4, '0')}`;
};
export const newWhy = (): Why => ({ ticket: suggestTicket(), reason: '' });
const whyBody = (why: Why) => ({ ticketNumber: why.ticket.trim(), reason: why.reason.trim() });

export const lineKey = (plan: Paid, cycle: Cycle) => `${plan}/${cycle}`;

/* ---------- prices ---------- */
/** What is typed per line: digits only, blank = no price. */
export type PriceForm = Record<string, string>;
export const priceFormOf = (list: PriceList): PriceForm =>
  Object.fromEntries(list.items.map((item) => [lineKey(item.plan, item.cycle), item.amount === null ? '' : String(item.amount)]));

export const priceText = (amount: number | null) => (amount === null ? 'Belum diatur' : amount === 0 ? 'Gratis' : formatRupiah(amount));

/** Only the lines that changed are sent. An error names the line. */
export function priceBody(form: PriceForm, current: PriceList, why: Why): { body: RequestInput<'changePlanPrices'>['body'] } | { error: string } {
  const items: RequestInput<'changePlanPrices'>['body']['items'] = [];
  for (const line of current.items) {
    const typed = (form[lineKey(line.plan, line.cycle)] ?? '').replace(/[\s.]/g, '');
    if (typed !== '' && !/^[0-9]+$/.test(typed)) return { error: 'Harga hanya boleh angka, dalam rupiah penuh' };
    const amount = typed === '' ? null : Number(typed);
    if (amount !== null && amount > 100_000_000) return { error: 'Harga terlalu besar (paling banyak Rp100.000.000)' };
    if (amount !== line.amount) items.push({ plan: line.plan, cycle: line.cycle, amount });
  }
  if (items.length === 0) return { error: 'Belum ada harga yang diubah' };
  return { body: { items, ...whyBody(why) } };
}

/* ---------- the platform bank account ---------- */
export function platformAccountBody(form: BankForm, why: Why, totpCode: string): { body: RequestInput<'changePlatformBankAccount'>['body'] } | { error: string } {
  const result = bankBody(form);
  if ('error' in result) return result;
  if (!/^\d{6}$/.test(totpCode)) return { error: 'Masukkan kode authenticator yang baru (6 angka)' };
  return { body: { ...result.body, totpCode, ...whyBody(why) } };
}

/* ---------- invoices ---------- */
export interface InvoiceForm { plan: Paid; cycle: Cycle; periodStart: string; dueDate: string }

/** The day after the latest period an existing invoice covers is not guessed: the admin picks the start. */
export function invoiceBody(form: InvoiceForm, why: Why): { body: RequestInput<'createInvoice'>['body'] } | { error: string } {
  if (!form.periodStart) return { error: 'Pilih tanggal mulai periode' };
  if (form.dueDate && form.dueDate < form.periodStart) return { error: 'Jatuh tempo tidak boleh sebelum periode mulai' };
  return { body: { plan: form.plan, cycle: form.cycle, periodStart: form.periodStart, ...(form.dueDate ? { dueDate: form.dueDate } : {}), ...whyBody(why) } };
}

/** What an invoice would be for, from the price list: shown before the admin issues it. */
export function priceFor(list: PriceList | undefined, plan: Paid, cycle: Cycle): { text: string; canIssue: boolean } {
  const amount = list?.items.find((item) => item.plan === plan && item.cycle === cycle)?.amount;
  if (amount === undefined) return { text: 'Memuat harga…', canIssue: false };
  if (amount === null) return { text: 'Harga belum diatur. Atur dulu di Pengaturan.', canIssue: false };
  if (amount === 0) return { text: 'Harga gratis, tidak ada tagihan. Beri masa berlaku lewat Ubah paket.', canIssue: false };
  return { text: `Jumlah tagihan ${formatRupiah(amount)}`, canIssue: true };
}

export const markPaidBody = (reference: string, why: Why): { body: RequestInput<'markInvoicePaid'>['body'] } | { error: string } =>
  reference.trim() ? { body: { reference: reference.trim(), ...whyBody(why) } } : { error: 'Isi catatan transfer, mis. nomor bukti' };
export const cancelBody = (why: Why): RequestInput<'cancelInvoice'>['body'] => whyBody(why);

export const INVOICE_PLANS = PAID_PLANS;
export const INVOICE_CYCLES = BILLING_CYCLES;

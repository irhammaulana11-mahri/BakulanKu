import { INVOICE_STATUSES } from '@bakulanku/shared';
import { type ResponseOf } from '@/lib/api';

export type Billing = ResponseOf<'getMerchantBilling'>;
export type InvoiceItem = Billing['invoices'][number];

export const STATUS_LABELS: Record<(typeof INVOICE_STATUSES)[number], string> = {
  belum_dibayar: 'Belum dibayar',
  lunas: 'Lunas',
  batal: 'Dibatalkan',
};
export const CYCLE_LABELS = { bulanan: 'Bulanan', tahunan: 'Tahunan' } as const;
export const dateOnly = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
export const day = (isoDate: string) => dateOnly.format(new Date(`${isoDate}T00:00:00+07:00`));

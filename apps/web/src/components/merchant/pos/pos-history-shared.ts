import type { ResponseOf } from '@/lib/api';

export type SaleItem = ResponseOf<'listPosSales'>['items'][number];
export type HistoryFilter = 'semua' | 'selesai' | 'dibatalkan';
export type HistoryPageSize = 10 | 20 | 50 | 'semua';

const TEN_MINUTES_MS = 10 * 60 * 1000;

export const PAGE_SIZE_OPTIONS: { value: HistoryPageSize; label: string }[] = [
  { value: 10, label: '10 / halaman' },
  { value: 20, label: '20 / halaman' },
  { value: 50, label: '50 / halaman' },
  { value: 'semua', label: 'Semua' },
];

export const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });

export const controlClass =
  'h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none';

export function itemsSummary(sale: SaleItem): string {
  const items = sale.items.filter((i) => i.status === 'tersedia').map((i) => i.productName).join(', ');
  if (sale.buyerName && sale.buyerName !== 'Pembeli di lapak') {
    return `${sale.buyerName} · ${items}`;
  }
  return items;
}

export function paidTimestamp(sale: SaleItem): string {
  return sale.history.find((h) => h.status === 'selesai')?.at ?? sale.createdAt;
}

export function isWithinVoidWindow(paidAt: string): boolean {
  return Date.now() - new Date(paidAt).getTime() <= TEN_MINUTES_MS;
}

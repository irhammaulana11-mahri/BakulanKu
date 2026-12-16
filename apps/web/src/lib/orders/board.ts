/** The merchant's order board: which tab an order sits in and the one thing to do next. */
import { formatQuantity, ORDER_STATUS_LABELS, type OrderStatus, type Permission } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';

export type Order = ResponseOf<'getMerchantOrder'>;
export type OrderLine = Order['items'][number];

export const BOARD_TABS = [
  { id: 'baru', label: 'Baru', statuses: ['baru', 'konfirmasi_harga'], empty: 'Belum ada pesanan baru' },
  { id: 'siapkan', label: 'Disiapkan', statuses: ['menunggu_bayar', 'bayar_saat_ambil', 'disiapkan'], empty: 'Tidak ada yang perlu disiapkan' },
  { id: 'siap', label: 'Siap', statuses: ['siap_diambil'], empty: 'Tidak ada yang menunggu diambil' },
  { id: 'selesai', label: 'Selesai', statuses: ['selesai', 'dibatalkan'], empty: 'Belum ada pesanan selesai' },
] as const satisfies readonly { id: string; label: string; statuses: readonly OrderStatus[]; empty: string }[];

export type TabId = (typeof BOARD_TABS)[number]['id'];

/** The board asks status by status, so an order that moves meanwhile can arrive twice: the later answer wins. */
export const uniqueOrders = (orders: readonly Order[]): Order[] => [...new Map(orders.map((o) => [o.id, o])).values()];

/** Waiting orders are a queue (oldest first); finished ones are history (newest first). */
export function sortForTab(tab: TabId, orders: readonly Order[]): Order[] {
  const direction = tab === 'selesai' ? -1 : 1;
  return [...orders].sort((a, b) => direction * a.createdAt.localeCompare(b.createdAt));
}

export type NextAction = { kind: 'terima' | 'konfirmasi' | 'siapkan' | 'siap' | 'serahkan'; label: string };

/** Only hides things: the API checks the same permissions again. */
export function nextAction(order: Order, permissions: readonly Permission[]): NextAction | null {
  const process = permissions.includes('pesanan.proses');
  if (order.status === 'baru') {
    // The buyer has not tapped "Ya, ini pesanan saya" yet: nothing to do but wait (or cancel).
    if (!order.phoneConfirmed) return null;
    if (order.canAcceptDirectly) return process ? { kind: 'terima', label: 'Terima' } : null;
    return permissions.includes('pesanan.konfirmasi_harga') ? { kind: 'konfirmasi', label: 'Konfirmasi harga' } : null;
  }
  if (!process) return null;
  if (order.status === 'bayar_saat_ambil') return { kind: 'siapkan', label: 'Mulai siapkan' };
  if (order.status === 'disiapkan') return { kind: 'siap', label: 'Tandai siap' };
  if (order.status === 'siap_diambil') return { kind: 'serahkan', label: 'Serahkan' };
  return null;
}

export function orderChip(order: Order): { label: string; tone: 'neutral' | 'warning' | 'success' } {
  if (order.status === 'baru') {
    if (!order.phoneConfirmed) return { label: 'Belum dikonfirmasi pembeli', tone: 'warning' };
    return order.canAcceptDirectly
      ? { label: 'Siap diterima', tone: 'success' }
      : { label: 'Perlu konfirmasi harga', tone: 'warning' };
  }
  if (order.status === 'konfirmasi_harga') return { label: 'Menunggu jawaban pembeli', tone: 'neutral' };
  const done = order.status === 'siap_diambil' || order.status === 'selesai';
  return { label: ORDER_STATUS_LABELS[order.status], tone: done ? 'success' : 'neutral' };
}

export function itemsSummary(items: readonly OrderLine[]): string {
  const sold = items.filter((i) => i.status === 'tersedia' && i.finalQuantity !== '0');
  // With nothing left to sell, say what was asked for.
  const lines = sold.length ? sold : items.filter((i) => i.replacesItemId === null)
    .map((i) => ({ ...i, finalQuantity: null }));
  return lines
    .map((i) => `${i.productName} ${formatQuantity(i.finalQuantity ?? i.requestedQuantity, i.unit)}`)
    .join(', ');
}

const SOURCE_LABELS: Record<Order['source'], string> = { web: 'Web', whatsapp: 'WA', aplikasi: 'Aplikasi', kasir: 'Kasir' };

export const sourceLabel = (source: Order['source']) => SOURCE_LABELS[source];

/** Where the buyer pinned a delivery order, as a map link (the same Google Maps form as "Cari lapak"); null when there is no point. */
export function deliveryMapUrl(order: Order): string | null {
  const { method, latitude, longitude } = order.delivery;
  if (method !== 'kirim' || latitude === null || longitude === null) return null;
  return `https://www.google.com/maps?q=${latitude},${longitude}`;
}

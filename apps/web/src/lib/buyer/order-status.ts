import { canTransition, type OrderStatus } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';

export type BuyerOrder = ResponseOf<'getOrder'>;
export type BuyerOrderItem = BuyerOrder['items'][number];

export interface GroupedOrderLine {
  item: BuyerOrderItem;
  substitute: BuyerOrderItem | null;
}

export const CANCEL_REASON_PRESETS: readonly string[] = [
  'Salah pesan barang',
  'Berubah pikiran / tidak jadi',
  'Terlalu lama menunggu konfirmasi',
];

/** Extracts the secret order token from the URL fragment (`#t=...`) so it never touches server logs. */
export function parseOrderTokenFromHash(hash: string): string | undefined {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!cleaned) return undefined;
  const params = new URLSearchParams(cleaned);
  const token = params.get('t')?.trim();
  return token ? token : undefined;
}

/** Builds the secret status link with the token in the fragment only, never in query parameters. */
export function buildOrderStatusHref(orderId: string, trackingToken: string): string {
  return `/pesanan/${orderId}#t=${encodeURIComponent(trackingToken)}`;
}

export function groupOrderItems(items: readonly BuyerOrderItem[]): {
  lines: GroupedOrderLine[];
  pendingSubstitutions: number;
} {
  const substitutesByOriginal = new Map<string, BuyerOrderItem>();
  for (const item of items) {
    if (item.replacesItemId) substitutesByOriginal.set(item.replacesItemId, item);
  }

  const lines: GroupedOrderLine[] = [];
  for (const item of items) {
    if (item.replacesItemId) continue;
    lines.push({
      item,
      substitute: substitutesByOriginal.get(item.id) ?? null,
    });
  }

  const pendingSubstitutions = items.filter(
    (item) => item.replacesItemId !== null && item.approval === 'menunggu',
  ).length;

  return { lines, pendingSubstitutions };
}

export function canBuyerCancelOrder(status: OrderStatus): boolean {
  return canTransition(status, 'dibatalkan', 'pembeli');
}

export interface BuyerOrderStage {
  index: 0 | 1 | 2 | 3;
  currentLabel: string;
}

/** Maps order status to the 4-stage buyer progress stepper without claiming preparation before it starts. */
export function buyerOrderStage(status: OrderStatus): BuyerOrderStage | null {
  switch (status) {
    case 'dibatalkan':
      return null;
    case 'baru':
      return { index: 0, currentLabel: 'Menunggu pedagang' };
    case 'konfirmasi_harga':
      return { index: 0, currentLabel: 'Menunggu konfirmasi' };
    case 'menunggu_bayar':
      return { index: 0, currentLabel: 'Menunggu pembayaran' };
    case 'bayar_saat_ambil':
      return { index: 0, currentLabel: 'Menunggu disiapkan' };
    case 'disiapkan':
      return { index: 1, currentLabel: 'Tahap saat ini' };
    case 'siap_diambil':
      return { index: 2, currentLabel: 'Tahap saat ini' };
    case 'selesai':
      return { index: 3, currentLabel: 'Selesai' };
    case 'bill_terbuka':
      return { index: 0, currentLabel: 'Tahap saat ini' };
  }
}

/**
 * The API stores finalQuantity: "0" when an item is out of stock, replaced, or rejected as a
 * substitute. Show the requested quantity in those cases so the buyer sees what was ordered.
 */
export function displayedItemQuantity(item: BuyerOrderItem): string {
  if (item.replacesItemId !== null && item.approval === 'ditolak') {
    return item.requestedQuantity;
  }
  if (item.replacesItemId === null && item.status !== 'tersedia') {
    return item.requestedQuantity;
  }
  return item.finalQuantity ?? item.requestedQuantity;
}

export function validateCancelReason(reason: string): string | undefined {
  const trimmed = reason.trim();
  if (trimmed.length < 3) return 'Alasan pembatalan minimal 3 huruf';
  if (trimmed.length > 300) return 'Alasan pembatalan paling banyak 300 huruf';
  return undefined;
}

export function formatOrderDateTime(iso: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

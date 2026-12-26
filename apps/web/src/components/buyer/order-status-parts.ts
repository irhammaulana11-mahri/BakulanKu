import { ORDER_STATUS_LABELS, type OrderStatus } from '@bakulanku/shared';

/** The radio value for "Alasan lain" (a reason the buyer types). */
export const OTHER_REASON = '__lainnya__';

export function statusTone(status: OrderStatus): 'neutral' | 'warning' | 'success' {
  if (status === 'siap_diambil' || status === 'selesai') return 'success';
  if (status === 'konfirmasi_harga' || status === 'dibatalkan' || status === 'menunggu_bayar') return 'warning';
  return 'neutral';
}

export function statusLabel(status: OrderStatus, isDelivery: boolean): string {
  if (isDelivery && status === 'siap_diambil') return 'Siap dikirim';
  return ORDER_STATUS_LABELS[status];
}

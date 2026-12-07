import { api } from '@/lib/api';
import type { NextAction, Order } from './board';

/** The one-tap steps. Repeating one after a lost answer is safe: the API changes nothing twice. */
export function runAction(storeId: string, order: Order, kind: Exclude<NextAction['kind'], 'konfirmasi'>) {
  const params = { storeId, orderId: order.id };
  if (kind === 'terima') return api.request('acceptOrder', { params });
  return api.request('setOrderStatus', { params, body: { status: kind === 'siapkan' ? 'disiapkan' : 'siap_diambil' } });
}

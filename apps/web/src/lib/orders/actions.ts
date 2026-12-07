import { api } from '@/lib/api';
import type { NextAction, Order } from './board';

/** Steps done by a tap; the others open their own screen. */
export type StepKind = Exclude<NextAction['kind'], 'konfirmasi' | 'serahkan'>;

export const isStep = (kind: NextAction['kind']): kind is StepKind => kind !== 'konfirmasi' && kind !== 'serahkan';

/** The one-tap steps. Repeating one after a lost answer is safe: the API changes nothing twice. */
export function runAction(storeId: string, order: Order, kind: StepKind) {
  const params = { storeId, orderId: order.id };
  if (kind === 'terima') return api.request('acceptOrder', { params });
  return api.request('setOrderStatus', { params, body: { status: kind === 'siapkan' ? 'disiapkan' : 'siap_diambil' } });
}

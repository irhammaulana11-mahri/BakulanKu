import type { ResponseOf } from '@/lib/api';
import { uuid } from './products';

export type Order = ResponseOf<'getMerchantOrder'>;
export type OrderLine = Order['items'][number];

export function orderLine(overrides: Partial<OrderLine> = {}): OrderLine {
  return {
    id: uuid(), productId: uuid(), unitId: uuid(), productName: 'Cabai rawit', unit: 'kg', requestedQuantity: '1',
    finalQuantity: null, unitPrice: 60000, estimatedSubtotal: 60000, finalSubtotal: null, status: 'tersedia',
    allowSubstitute: false, replacesItemId: null, approval: null, unitContent: '1', acceptBlocker: null, availableStock: null,
    ...overrides,
  };
}

export function order(overrides: Partial<Order> = {}): Order {
  return {
    id: uuid(), number: '1', code: 'BK-7K3M9Q', phoneConfirmed: true, messageStatus: null, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, status: 'baru', storeName: 'Lapak', buyerName: 'Bu Sri', buyerPhone: '+6281200000000',
    source: 'web', paymentMethod: 'bayar_saat_ambil', pickupAt: null, itemPieceCount: null, note: null, estimatedTotal: 60000, finalTotal: null,
    pickupCode: null, proofs: [], canAcceptDirectly: false, items: [orderLine()], history: [], createdAt: '2026-12-07T01:00:00.000Z',
    review: null,
    delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 },
    ...overrides,
  };
}

import type { ResponseOf } from '@/lib/api';
import {
  CANCEL_REASON_PRESETS,
  buildOrderStatusHref,
  canBuyerCancelOrder,
  displayedItemQuantity,
  groupOrderItems,
  parseOrderTokenFromHash,
  validateCancelReason,
} from '@/lib/buyer/order-status';
import { describe, expect, it } from 'vitest';

type OrderItem = ResponseOf<'getOrder'>['items'][number];

const ID = {
  item1: '00000000-0000-4000-8000-000000000101',
  item2: '00000000-0000-4000-8000-000000000102',
  sub2: '00000000-0000-4000-8000-000000000103',
  prod1: '00000000-0000-4000-8000-000000000201',
  prod2: '00000000-0000-4000-8000-000000000202',
  prod3: '00000000-0000-4000-8000-000000000203',
  unit1: '00000000-0000-4000-8000-000000000301',
  unit2: '00000000-0000-4000-8000-000000000302',
  unit3: '00000000-0000-4000-8000-000000000303',
  order: '00000000-0000-4000-8000-000000000901',
};

describe('secret order link token helpers', () => {
  it('parses token from URL fragment without touching query strings', () => {
    expect(parseOrderTokenFromHash('#t=rahasia-123')).toBe('rahasia-123');
    expect(parseOrderTokenFromHash('#foo=1&t=abc%2Bdef')).toBe('abc+def');
    expect(parseOrderTokenFromHash('')).toBeUndefined();
    expect(parseOrderTokenFromHash('#')).toBeUndefined();
    expect(parseOrderTokenFromHash('#t=')).toBeUndefined();
  });

  it('builds status href with token in URL fragment only', () => {
    const href = buildOrderStatusHref(ID.order, 'tok+en/123');
    expect(href).toBe(`/pesanan/${ID.order}#t=tok%2Ben%2F123`);
    expect(href).not.toContain('?');
  });
});

describe('groupOrderItems', () => {
  it('pairs substitute offers under the original item and counts pending answers', () => {
    const items: OrderItem[] = [
      {
        id: ID.item1, productId: ID.prod1, unitId: ID.unit1, productName: 'Cabai Rawit', unit: 'kg',
        requestedQuantity: '0.25', finalQuantity: '0.3', unitPrice: 60_000, estimatedSubtotal: 15_000,
        finalSubtotal: 18_000, status: 'tersedia', allowSubstitute: false, replacesItemId: null, approval: null,
      },
      {
        id: ID.item2, productId: ID.prod2, unitId: ID.unit2, productName: 'Kopi Kapal Api', unit: 'renceng',
        requestedQuantity: '1', finalQuantity: '0', unitPrice: 14_000, estimatedSubtotal: 14_000,
        finalSubtotal: 0, status: 'diganti', allowSubstitute: true, replacesItemId: null, approval: null,
      },
      {
        id: ID.sub2, productId: ID.prod3, unitId: ID.unit3, productName: 'Kopi ABC Susu', unit: 'renceng',
        requestedQuantity: '1', finalQuantity: '1', unitPrice: 13_500, estimatedSubtotal: 13_500,
        finalSubtotal: 13_500, status: 'tersedia', allowSubstitute: false, replacesItemId: ID.item2, approval: 'menunggu',
      },
    ];

    const grouped = groupOrderItems(items);
    expect(grouped.lines).toHaveLength(2);
    expect(grouped.lines[0]?.substitute).toBeNull();
    expect(grouped.lines[1]?.item.id).toBe(ID.item2);
    expect(grouped.lines[1]?.substitute?.id).toBe(ID.sub2);
    expect(grouped.pendingSubstitutions).toBe(1);

    // Out-of-stock / replaced / rejected items keep showing requestedQuantity instead of "0".
    expect(displayedItemQuantity(grouped.lines[0]!.item)).toBe('0.3');
    expect(displayedItemQuantity(grouped.lines[1]!.item)).toBe('1');
    expect(displayedItemQuantity({ ...items[2]!, finalQuantity: '0', approval: 'ditolak' })).toBe('1');
  });
});

describe('cancellation rules', () => {
  it('allows buyer cancellation only before preparation starts', () => {
    expect(canBuyerCancelOrder('baru')).toBe(true);
    expect(canBuyerCancelOrder('konfirmasi_harga')).toBe(true);
    expect(canBuyerCancelOrder('menunggu_bayar')).toBe(true);
    expect(canBuyerCancelOrder('bayar_saat_ambil')).toBe(true);
    expect(canBuyerCancelOrder('disiapkan')).toBe(false);
    expect(canBuyerCancelOrder('siap_diambil')).toBe(false);
    expect(canBuyerCancelOrder('selesai')).toBe(false);
    expect(canBuyerCancelOrder('dibatalkan')).toBe(false);
  });

  it('validates cancellation reason length', () => {
    expect(CANCEL_REASON_PRESETS.length).toBeGreaterThanOrEqual(3);
    expect(validateCancelReason('ab')).toBeDefined();
    expect(validateCancelReason('Salah pilih barang')).toBeUndefined();
    expect(validateCancelReason('x'.repeat(301))).toBeDefined();
  });
});

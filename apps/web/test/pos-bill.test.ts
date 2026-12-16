import { describe, expect, it } from 'vitest';
import { ApiError, ConnectionError } from '@/lib/api';
import {
  activeBillItems,
  BILL_FULL_MESSAGE,
  billDisplayTotal,
  billErrorMessage,
  formatBillAge,
  isBillFromYesterday,
  validateBillBuyerName,
  type PosBillItem,
} from '@/lib/pos/bill';

const makeItem = (id: string, status: PosBillItem['status']): PosBillItem => ({
  id,
  productId: '00000000-0000-4000-8000-000000000101',
  unitId: '00000000-0000-4000-8000-000000000501',
  productName: 'Kopi',
  unit: 'sachet',
  requestedQuantity: '1',
  finalQuantity: '1',
  unitPrice: 1500,
  estimatedSubtotal: 1500,
  finalSubtotal: 1500,
  status,
  allowSubstitute: false,
  replacesItemId: null,
  approval: null,
  unitContent: '1',
  acceptBlocker: null,
  availableStock: null,
});

describe('open bill helpers', () => {
  it('validates buyer name length between 2 and 40 trimmed characters', () => {
    expect(validateBillBuyerName('   ')).toBe('Nama pemesan wajib diisi.');
    expect(validateBillBuyerName(' A ')).toBe('Nama pemesan minimal 2 huruf.');
    expect(validateBillBuyerName('A'.repeat(41))).toBe('Nama pemesan maksimal 40 huruf.');
    expect(validateBillBuyerName('Meja 2')).toBeNull();
  });

  it('detects bills opened on a previous day in store timezone (Asia/Jakarta)', () => {
    const now = new Date('2026-12-16T01:00:00+07:00');
    expect(isBillFromYesterday('2026-12-15T23:30:00+07:00', now)).toBe(true);
    expect(isBillFromYesterday('2026-12-16T00:05:00+07:00', now)).toBe(false);
  });

  it('formats elapsed open duration in Indonesian', () => {
    const now = new Date('2026-12-16T12:00:00+07:00');
    expect(formatBillAge('2026-12-16T11:59:30+07:00', now)).toBe('Baru saja');
    expect(formatBillAge('2026-12-16T11:45:00+07:00', now)).toBe('15 menit');
    expect(formatBillAge('2026-12-16T09:00:00+07:00', now)).toBe('3 jam');
    expect(formatBillAge('2026-12-14T12:00:00+07:00', now)).toBe('2 hari');
  });

  it('uses finalTotal instead of estimatedTotal and filters cancelled lines', () => {
    expect(billDisplayTotal({ finalTotal: 12000, estimatedTotal: 5000 })).toBe(12000);
    expect(billDisplayTotal({ finalTotal: 0, estimatedTotal: 5000 })).toBe(0);
    expect(billDisplayTotal({ finalTotal: null, estimatedTotal: 5000 })).toBe(5000);

    const active = activeBillItems({
      items: [makeItem('1', 'tersedia'), makeItem('2', 'dibatalkan'), makeItem('3', 'tersedia')],
    });
    expect(active.map((i) => i.id)).toEqual(['1', '3']);
  });

  it('maps open-bill error codes and network errors to friendly Indonesian messages', () => {
    expect(billErrorMessage(new ApiError(409, 'bill_penuh', 'penuh'))).toBe(BILL_FULL_MESSAGE);
    expect(billErrorMessage(new ApiError(409, 'kunci_dipakai', 'conflict'))).toContain('Muat ulang');
    expect(billErrorMessage(new ApiError(404, 'baris_tidak_ada', ''))).toContain('Muat ulang');
    expect(billErrorMessage(new ApiError(409, 'bill_belum_dibayar', ''))).toContain('Batalkan bill');
    expect(billErrorMessage(new ApiError(409, 'stok_kurang', 'Stok Kopi tidak cukup'))).toBe('Stok Kopi tidak cukup');
    expect(billErrorMessage(new ConnectionError('network'))).toContain('Anda');
  });
});

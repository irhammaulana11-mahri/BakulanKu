import { describe, expect, it } from 'vitest';
import { lowStockHeadline, lowStockLine } from '@/lib/merchant/low-stock';

describe('low stock wording', () => {
  it('names only the counts that are not zero', () => {
    expect(lowStockHeadline({ emptyCount: 3, lowCount: 2 })).toBe('3 barang habis, 2 barang hampir habis');
    expect(lowStockHeadline({ emptyCount: 0, lowCount: 4 })).toBe('4 barang hampir habis');
    expect(lowStockHeadline({ emptyCount: 1, lowCount: 0 })).toBe('1 barang habis');
  });

  it('shows what is left against the limit, with a decimal comma', () => {
    expect(lowStockLine({ level: 'habis', unit: 'kg', onHand: '0', minimum: '5' })).toBe('Habis');
    expect(lowStockLine({ level: 'menipis', unit: 'kg', onHand: '1.5', minimum: '5' })).toBe('Sisa 1,5 kg (batas 5 kg)');
    expect(lowStockLine({ level: 'menipis', unit: 'pcs', onHand: '2', minimum: null })).toBe('Sisa 2 pcs');
  });
});

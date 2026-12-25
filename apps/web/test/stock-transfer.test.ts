import { describe, expect, it } from 'vitest';
import { lineError, normalizeAmount, receivers, suggestMatch, type StallGood } from '@/lib/merchant/stock-transfer';

const good = (over: Partial<StallGood> = {}): StallGood => ({
  productId: '11111111-1111-4111-8111-111111111111', name: 'Gula', unit: 'kg', kind: 'timbang', categoryName: null,
  onHand: '10', minimum: null, level: 'ada', ...over,
});

describe('suggestMatch', () => {
  it('matches the same name and base unit whatever the case and spaces', () => {
    const other = good({ productId: '22222222-2222-4222-8222-222222222222', name: '  gula ' });
    expect(suggestMatch(good(), [other])).toBe(other);
  });
  it('suggests nothing when the unit differs or two goods match', () => {
    expect(suggestMatch(good(), [good({ unit: 'pcs' })])).toBeNull();
    expect(suggestMatch(good(), [good(), good({ productId: '33333333-3333-4333-8333-333333333333' })])).toBeNull();
  });
  it('lists only goods of the same unit as receivers', () => {
    expect(receivers(good(), [good({ unit: 'pcs', name: 'Telur' }), good({ name: 'Gula pasir' })]).map((g) => g.name)).toEqual(['Gula pasir']);
  });
});

describe('lineError', () => {
  const line = (quantity: string, toProductId = 'x') => ({ fromProductId: 'a', toProductId, quantity });
  it('lets a fitting quantity go, with a comma as decimal sign', () => {
    expect(lineError(line('2,5'), good())).toBeUndefined();
    expect(normalizeAmount(' 2,5 ')).toBe('2.5');
  });
  it('refuses unusable amounts in words', () => {
    expect(lineError(line(''), good())).toMatch(/jumlah dengan angka/);
    expect(lineError(line('0'), good())).toMatch(/lebih dari nol/);
    expect(lineError(line('1,2345'), good())).toMatch(/tiga angka/);
    expect(lineError(line('11'), good())).toMatch(/hanya 10 kg/);
  });
  it('wants whole numbers for counted goods, a destination, and a chosen good', () => {
    expect(lineError(line('1.5'), good({ kind: 'satuan', unit: 'pcs' }))).toMatch(/harus bulat/);
    expect(lineError(line('1', ''), good())).toMatch(/Pilih barang tujuan/);
    expect(lineError(line('1'), undefined)).toBe('Pilih barangnya.');
  });
});

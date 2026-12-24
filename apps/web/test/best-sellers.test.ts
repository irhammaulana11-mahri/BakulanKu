import { describe, expect, it } from 'vitest';
import { profitLabel, quantityLabel, shareLabel } from '@/lib/merchant/best-sellers';

describe('shareLabel', () => {
  it('is the share of all sales in whole percent, and never claims 0% for something that sold', () => {
    expect(shareLabel(25_000, 100_000)).toBe('25%');
    expect(shareLabel(1_000, 100_000)).toBe('1%');
    expect(shareLabel(10, 100_000)).toBe('kurang dari 1%');
    expect(shareLabel(100_000, 100_000)).toBe('100%');
  });
  it('has nothing to say when nothing was sold', () => {
    expect(shareLabel(0, 0)).toBe('0%');
  });
});

describe('quantityLabel', () => {
  it('writes the amount with a decimal comma and its unit', () => {
    expect(quantityLabel('14', 'pcs')).toBe('14 pcs');
    expect(quantityLabel('2.5', 'kg')).toBe('2,5 kg');
  });
});

describe('profitLabel', () => {
  it('says what was earned, a loss as a loss, and that the cost is not complete rather than guessing', () => {
    expect(profitLabel(14_000)).toBe('Untung Rp14.000');
    expect(profitLabel(-2_000)).toBe('Rugi Rp2.000');
    expect(profitLabel(null)).toBe('Untung belum lengkap (ada modal yang belum diketahui)');
  });
});

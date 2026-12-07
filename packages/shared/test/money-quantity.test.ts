import { describe, expect, it } from 'vitest';
import { formatRupiah, rupiahSchema, sumRupiah } from '../src/money';
import { formatQuantity, lineTotal, parseQuantity, quantitySchema } from '../src/quantity';

describe('money', () => {
  it('accepts only non-negative safe integers', () => {
    for (const ok of [0, 1, 38000, Number.MAX_SAFE_INTEGER]) expect(rupiahSchema.safeParse(ok).success).toBe(true);
    for (const bad of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 2, '100'])
      expect(rupiahSchema.safeParse(bad).success).toBe(false);
  });
  it('formats as Indonesian rupiah', () => {
    expect(formatRupiah(0)).toBe('Rp0');
    expect(formatRupiah(51800)).toBe('Rp51.800');
    expect(formatRupiah(-3800)).toBe('-Rp3.800');
    expect(() => formatRupiah(1.5)).toThrow();
  });
  it('sums without precision loss and refuses overflow', () => {
    expect(sumRupiah([22800, 15000, 14000])).toBe(51800);
    expect(() => sumRupiah([Number.MAX_SAFE_INTEGER, 1])).toThrow();
  });
});

describe('quantity', () => {
  it('is a decimal string with at most 7 integer and 3 fraction digits', () => {
    for (const ok of ['0.001', '1', '0.250', '9999999.999']) expect(quantitySchema.safeParse(ok).success).toBe(true);
    for (const bad of ['-1', '1.0001', '10000000', 'abc', '', '1,5', 1.5])
      expect(quantitySchema.safeParse(bad).success).toBe(false);
  });
  it('parses into integer thousandths', () => {
    expect(parseQuantity('0.6')).toBe(600n);
    expect(parseQuantity('2')).toBe(2000n);
    expect(parseQuantity('0.025')).toBe(25n);
  });
  it('matches the mockup: weighed goods round to the nearest Rp100', () => {
    expect(lineTotal(38000, '0.6', 'kg')).toBe(22800);
    expect(lineTotal(60000, '0.25', 'kg')).toBe(15000);
    expect(lineTotal(14000, '1', 'kg')).toBe(14000);
    expect(lineTotal(38000, '0.333', 'kg')).toBe(12700); // 12654
    expect(lineTotal(10000, '0.125', 'kg')).toBe(1300); // 1250, half rounds up
  });
  it('multiplies counted goods exactly and refuses fractions of them', () => {
    expect(lineTotal(3000, '3', 'ikat')).toBe(9000);
    expect(lineTotal(2550, '1', 'butir')).toBe(2550);
    expect(() => lineTotal(3000, '1.5', 'ikat')).toThrow();
  });
  it('formats with an Indonesian decimal comma', () => {
    expect(formatQuantity('0.600', 'kg')).toBe('0,6 kg');
    expect(formatQuantity('3.000', 'ikat')).toBe('3 ikat');
  });
});

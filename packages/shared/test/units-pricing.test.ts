import { describe, expect, it } from 'vitest';
import { priceLine, resolveUnitPrice } from '../src/pricing';
import { stockQuantitySchema, toBaseQuantity } from '../src/units';

describe('unit conversion', () => {
  it.each([
    ['renceng of 10 sachets', '3', '10', '30'],
    ['dus of 40 pieces', '2', '40', '80'],
    ['sak of 25 kg', '1', '25', '25'],
    ['the base unit itself', '7', '1', '7'],
    ['loose weight', '0.25', '1', '0.25'],
    ['half a sak', '0.5', '25', '12.5'],
    ['a fractional content (1.5 L pack counted in litres)', '4', '1.5', '6'],
  ])('converts %s', (_label, quantity, unitContent, base) => {
    expect(toBaseQuantity(quantity, unitContent)).toBe(base);
  });

  it('refuses a result that does not fit three decimals instead of rounding stock', () => {
    expect(() => toBaseQuantity('0.001', '0.5')).toThrow(/decimals/);
  });

  it('refuses an empty unit and a result beyond DECIMAL(12,3)', () => {
    expect(() => toBaseQuantity('1', '0')).toThrow(/content/);
    expect(() => toBaseQuantity('9999999', '1000')).toThrow(/large/);
  });

  it('stores stock as DECIMAL(12,3)', () => {
    for (const ok of ['0', '999999999.999']) expect(stockQuantitySchema.safeParse(ok).success).toBe(true);
    for (const bad of ['1000000000', '1.0001', '-1']) expect(stockQuantitySchema.safeParse(bad).success).toBe(false);
  });
});

describe('wholesale price', () => {
  const rice = { price: 15000, wholesale: { price: 13500, minQuantity: '10' } };

  it.each([
    ['9.999', 15000],
    ['10', 13500],
    ['10.5', 13500],
  ])('for %s kg charges %i per kg', (quantity, expected) => {
    expect(resolveUnitPrice(quantity, rice)).toBe(expected);
  });

  it('is ignored when today’s normal price is already cheaper', () => {
    expect(resolveUnitPrice('20', { price: 12000, wholesale: rice.wholesale })).toBe(12000);
  });

  it('is not applied when the store has none (or its plan does not include it)', () => {
    expect(resolveUnitPrice('500', { price: 15000 })).toBe(15000);
  });

  it('prices a line with the tier decided by the final quantity', () => {
    expect(priceLine('10', rice, { weighed: true })).toEqual({ unitPrice: 13500, total: 135000 });
    expect(priceLine('9.95', rice, { weighed: true })).toEqual({ unitPrice: 15000, total: 149300 });
  });

  it('prices dus as its own unit', () => {
    const dus = { price: 110000, wholesale: { price: 105000, minQuantity: '5' } };
    expect(priceLine('4', dus, { weighed: false })).toEqual({ unitPrice: 110000, total: 440000 });
    expect(priceLine('5', dus, { weighed: false })).toEqual({ unitPrice: 105000, total: 525000 });
  });
});

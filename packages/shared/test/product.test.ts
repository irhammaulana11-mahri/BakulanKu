import { describe, expect, it } from 'vitest';
import { PRODUCT_KINDS, isWeighedLine, requiresStockTracking } from '../src/product';

describe('product kinds', () => {
  it('has the three kinds of the PRD', () => expect([...PRODUCT_KINDS]).toEqual(['timbang', 'satuan', 'kemasan']));

  it('weighs only weigh-goods sold in their base unit', () => {
    expect(isWeighedLine('timbang', true)).toBe(true);
    expect(isWeighedLine('timbang', false)).toBe(false); // a sak of rice is counted
    expect(isWeighedLine('satuan', true)).toBe(false);
    expect(isWeighedLine('kemasan', true)).toBe(false); // "beras 5 kg" in a bag
  });

  it('makes stock tracking mandatory for packaged goods only', () => {
    expect(PRODUCT_KINDS.filter(requiresStockTracking)).toEqual(['kemasan']);
  });
});

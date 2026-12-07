import { describe, expect, it } from 'vitest';
import { costOfStock } from '../src/stock-cost';

describe('costOfStock (weighted average, whole rupiah)', () => {
  it('takes the share of the stock value that leaves', () => {
    expect(costOfStock(300_000, '20', '3')).toBe(45_000);
    expect(costOfStock(100_000, '10', '2.5')).toBe(25_000);
  });

  it('rounds to the nearest rupiah, never a fraction', () => {
    expect(costOfStock(10_000, '3', '1')).toBe(3_333);
    expect(costOfStock(20_000, '3', '1')).toBe(6_667);
  });

  it('three thirds add back up to the whole value', () => {
    let value = 10_000;
    let onHand = 3;
    let taken = 0;
    for (let i = 0; i < 3; i++) {
      const cost = costOfStock(value, String(onHand), '1');
      taken += cost;
      value -= cost;
      onHand -= 1;
    }
    expect(taken).toBe(10_000);
  });

  it('never takes more than the whole value, even when more leaves than is recorded', () => {
    expect(costOfStock(100_000, '10', '12')).toBe(100_000);
  });

  it('is zero when nothing is recorded on hand (stock may already be minus)', () => {
    expect(costOfStock(0, '0', '1')).toBe(0);
    expect(costOfStock(5_000, '-2', '1')).toBe(0);
  });
});

describe('formatStock', () => {
  it('writes thousandths back as a balance, sign included', async () => {
    const { formatStock } = await import('../src/units');
    expect(formatStock(25_500n)).toBe('25.5');
    expect(formatStock(-1_500n)).toBe('-1.5');
    expect(formatStock(-3_000n)).toBe('-3');
    expect(formatStock(0n)).toBe('0');
    expect(formatStock(7n)).toBe('0.007');
  });
});

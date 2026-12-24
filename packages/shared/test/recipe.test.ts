import { describe, expect, it } from 'vitest';
import { recipeCost, recipeQuantity } from '../src/recipe';

describe('recipeQuantity', () => {
  it('multiplies the portions sold by the amount of one portion', () => {
    expect(recipeQuantity('2', '0.200')).toBe('0.4');
    expect(recipeQuantity('0.5', '0.250')).toBe('0.125');
    expect(recipeQuantity('3', '1')).toBe('3');
  });
  it('rounds half up to three decimals', () => {
    expect(recipeQuantity('0.5', '0.003')).toBe('0.002');
    expect(recipeQuantity('0.4', '0.003')).toBe('0.001');
  });
  it('gives null when the amount rounds to nothing', () => {
    expect(recipeQuantity('0.001', '0.400')).toBeNull();
  });
});

describe('recipeCost', () => {
  it('adds what each ingredient cost at the weighted average', () => {
    // 1 kg of rice worth 12000 and 10 pieces worth 5000: 0.2 kg costs 2400, 2 pieces cost 1000.
    expect(recipeCost([
      { quantity: '0.2', onHand: '1', value: 12_000 },
      { quantity: '2', onHand: '10', value: 5_000 },
    ])).toBe(3_400);
  });
  it('is unknown when any ingredient has no stock or no value', () => {
    expect(recipeCost([{ quantity: '0.2', onHand: '1', value: 12_000 }, { quantity: '1', onHand: '0', value: 0 }])).toBeNull();
    expect(recipeCost([{ quantity: '1', onHand: '-2', value: 0 }])).toBeNull();
    expect(recipeCost([{ quantity: '1', onHand: '5', value: 0 }])).toBeNull();
  });
  it('is zero for a recipe with no parts', () => {
    expect(recipeCost([])).toBe(0);
  });
});

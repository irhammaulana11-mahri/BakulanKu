import { describe, expect, it } from 'vitest';
import { formatMargin, parseRecipeAmount } from '@/lib/recipe';

describe('parseRecipeAmount', () => {
  it('takes a plain number in the ingredient unit, with a comma or a point', () => {
    expect(parseRecipeAmount('0,2', 'kg')).toEqual({ ok: true, value: '0.2' });
    expect(parseRecipeAmount('2', 'butir')).toEqual({ ok: true, value: '2' });
    expect(parseRecipeAmount(' 1.5 ', 'liter')).toEqual({ ok: true, value: '1.5' });
  });
  it('turns grams into kilograms and millilitres into litres', () => {
    expect(parseRecipeAmount('200 g', 'kg')).toEqual({ ok: true, value: '0.2' });
    expect(parseRecipeAmount('250gram', 'kg')).toEqual({ ok: true, value: '0.25' });
    expect(parseRecipeAmount('5 ons', 'kg')).toEqual({ ok: true, value: '0.5' });
    expect(parseRecipeAmount('150 ml', 'liter')).toEqual({ ok: true, value: '0.15' });
    expect(parseRecipeAmount('1 kg', 'gram')).toEqual({ ok: true, value: '1000' });
  });
  it('refuses empty, zero, a unit that does not fit, and amounts finer than a thousandth', () => {
    expect(parseRecipeAmount('', 'kg').ok).toBe(false);
    expect(parseRecipeAmount('0', 'kg').ok).toBe(false);
    expect(parseRecipeAmount('3 butir', 'kg').ok).toBe(false);
    expect(parseRecipeAmount('0,5 g', 'kg').ok).toBe(false);
    expect(parseRecipeAmount('abc', 'kg').ok).toBe(false);
  });
});

describe('formatMargin', () => {
  it('says what is left of the price after the cost, or that the cost is not complete', () => {
    expect(formatMargin(15_000, 4_000)).toBe('Untung kotor Rp11.000 per porsi');
    expect(formatMargin(3_000, 4_000)).toBe('Rugi Rp1.000 per porsi');
    expect(formatMargin(15_000, null)).toBe('Perkiraan belum lengkap: ada bahan yang belum pernah dikulak');
    expect(formatMargin(null, 4_000)).toBeNull();
  });
});

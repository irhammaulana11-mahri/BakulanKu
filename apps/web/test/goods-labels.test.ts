import { GOODS_CATEGORIES } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { GOODS_LABELS } from '../src/lib/goods';

describe('the kinds of goods shown to people', () => {
  it('has one distinct label for every kind, in plain Indonesian', () => {
    const labels = GOODS_CATEGORIES.map((kind) => GOODS_LABELS[kind]);
    expect(labels.every((label) => label.trim().length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(GOODS_CATEGORIES.length);
  });

  it('lists "Lainnya" last, as the forms do', () => {
    expect(GOODS_LABELS[GOODS_CATEGORIES.at(-1)!]).toBe('Lainnya');
  });
});

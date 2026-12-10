import { describe, expect, it } from 'vitest';
import { changedCounts, describeDifference, inBatches, type StockTakeLine } from '@/lib/merchant/stock-take';

const line = (productId: string, counted: string | null): StockTakeLine => ({
  productId, productName: productId, unit: 'pcs', recorded: '10', counted, difference: null, adjustment: null,
});
const kinds = new Map([['a', false], ['w', true]]);

describe('stock count form', () => {
  it('sends only what was typed and differs from what is saved, with the comma as a point', () => {
    const lines = [line('a', null), line('w', '5'), line('c', null)];
    expect(changedCounts(lines, { a: '7', w: '5,5', c: '  ' }, kinds).rows).toEqual([{ productId: 'a', counted: '7' }, { productId: 'w', counted: '5.5' }]);
    expect(changedCounts([line('w', '5')], { w: '5' }, kinds).rows).toEqual([]);
  });

  it('zero is a real count', () => {
    expect(changedCounts([line('a', null)], { a: '0' }, kinds).rows).toEqual([{ productId: 'a', counted: '0' }]);
  });

  it('refuses a fraction of a pack and text, per line', () => {
    const { rows, errors } = changedCounts([line('a', null), line('w', null)], { a: '1,5', w: 'banyak' }, kinds);
    expect(rows).toEqual([]);
    expect(Object.keys(errors).sort()).toEqual(['a', 'w']);
  });

  it('splits into batches of 100', () => {
    expect(inBatches(Array.from({ length: 250 }, (_, i) => i)).map((b) => b.length)).toEqual([100, 100, 50]);
    expect(inBatches([])).toEqual([]);
  });

  it('describes a difference the way it is read', () => {
    expect([null, '0', '2', '-3', '0.5'].map(describeDifference)).toEqual(['Belum dihitung', 'Pas', '+2', '-3', '+0,5']);
  });
});

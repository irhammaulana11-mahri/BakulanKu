import { describe, expect, it } from 'vitest';
import { canAcceptDirectly, directAcceptBlockers, type AcceptLine, type StockLevel } from '../src/direct-accept';

const sachet = (quantity: string, unitContent = '1'): AcceptLine =>
  ({ productId: 'kopi', kind: 'kemasan', quantity, unitContent });
const stock = (onHand: string, reserved = '0', inStock = true): Record<string, StockLevel> =>
  ({ kopi: { onHand, reserved, inStock } });

describe('direct accept ("Terima")', () => {
  it('allows packaged goods covered by stock, up to the last one', () => {
    expect(canAcceptDirectly([sachet('30')], stock('30'))).toBe(true);
    expect(canAcceptDirectly([sachet('3', '10')], stock('30'))).toBe(true);
  });

  it('refuses when stock is short', () => {
    expect(directAcceptBlockers([sachet('31')], stock('30'))).toEqual([{ productId: 'kopi', reason: 'stok_kurang' }]);
  });

  it('adds up different units of the same product before comparing', () => {
    // 2 renceng (20) + 11 loose sachets = 31, although each line alone would fit
    expect(canAcceptDirectly([sachet('2', '10'), sachet('11')], stock('30'))).toBe(false);
    expect(canAcceptDirectly([sachet('2', '10'), sachet('10')], stock('30'))).toBe(true);
  });

  it('subtracts stock already promised to other orders', () => {
    expect(canAcceptDirectly([sachet('11')], stock('30', '20'))).toBe(false);
    expect(canAcceptDirectly([sachet('10')], stock('30', '20'))).toBe(true);
  });

  it('handles decimal and negative balances exactly', () => {
    expect(canAcceptDirectly([sachet('1', '1.5')], stock('1.5'))).toBe(true);
    expect(canAcceptDirectly([sachet('1', '1.5')], stock('1.499'))).toBe(false);
    expect(canAcceptDirectly([sachet('1')], stock('-2'))).toBe(false);
    expect(canAcceptDirectly([sachet('1')], stock('5', '8'))).toBe(false);
  });

  it('refuses a product marked as sold out or with no stock record', () => {
    expect(canAcceptDirectly([sachet('1')], stock('30', '0', false))).toBe(false);
    expect(canAcceptDirectly([sachet('1')], {})).toBe(false);
  });

  it.each(['timbang', 'satuan'] as const)('refuses an order with a %s item, even with plenty of stock', (kind) => {
    const lines: AcceptLine[] = [sachet('1'), { productId: 'cabai', kind, quantity: '1', unitContent: '1' }];
    const levels = { ...stock('30'), cabai: { onHand: '100', reserved: '0', inStock: true } };
    expect(directAcceptBlockers(lines, levels)).toEqual([{ productId: 'cabai', reason: 'perlu_konfirmasi' }]);
  });

  it('refuses an empty order', () => expect(canAcceptDirectly([], {})).toBe(false));
});

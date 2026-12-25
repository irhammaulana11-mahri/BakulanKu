import { describe, expect, it } from 'vitest';
import type { Product } from '@/lib/products/list';
import {
  addToSale, buildSaleBody, changeDue, findByBarcode, hasTobacco, priceSale, quickAmounts, removeLine, sellableUnits, setLineQuantity, unsellableReason,
} from '@/lib/pos/sale';

const unit = (id: string, extra: object = {}) => ({ id, name: 'pcs', content: '1', isBase: true, wholesale: null, price: null, isActive: true, ...extra });
const product = (id: string, extra: Partial<Product> = {}): Product => ({
  id, name: 'Mi goreng', categoryId: null, kind: 'kemasan', unit: 'pcs', barcode: null, isActive: true, inStock: true, isTobacco: false,
  tracksStock: true, isIngredient: false, serviceDurationHours: null, recipeCount: 0, photoId: null, stock: '10', minStock: null, price: 3500, units: [unit(`${id}-u`)], ...extra,
});
const noodles = product('p1', {
  units: [unit('u1'), unit('u2', { name: 'dus', content: '40', isBase: false, price: 120000, wholesale: { price: 110000, minQuantity: '2' } })],
});
const shallot = product('p2', { name: 'Bawang', kind: 'timbang', unit: 'kg', tracksStock: false, stock: null, price: 40000, units: [unit('u3', { name: 'kg' })] });

describe('the sale in progress', () => {
  it('adds to the same line, and starts another for another unit', () => {
    let lines = addToSale([], noodles, noodles.units[0]!, '1');
    lines = addToSale(lines, noodles, noodles.units[0]!, '2');
    lines = addToSale(lines, noodles, noodles.units[1]!, '1');
    expect(lines).toEqual([{ productId: 'p1', unitId: 'u1', quantity: '3' }, { productId: 'p1', unitId: 'u2', quantity: '1' }]);
  });

  it('adds fractions without float errors, and a quantity of zero removes the line', () => {
    let lines = addToSale([], shallot, shallot.units[0]!, '0.1');
    lines = addToSale(lines, shallot, shallot.units[0]!, '0.2');
    expect(lines[0]!.quantity).toBe('0.3');
    expect(setLineQuantity(lines, 'p2', 'u3', '0')).toEqual([]);
    expect(removeLine(lines, 'p2', 'u3')).toEqual([]);
  });

  it('prices base units from the product, others from their own, wholesale from its minimum', () => {
    const lines = [
      { productId: 'p1', unitId: 'u1', quantity: '3' },
      { productId: 'p1', unitId: 'u2', quantity: '2' },
      { productId: 'p2', unitId: 'u3', quantity: '0.5' },
    ];
    const priced = priceSale(lines, [noodles, shallot]);
    expect(priced.lines.map((l) => [l.unitPrice, l.subtotal, l.wholesale])).toEqual([
      [3500, 10500, false], [110000, 220000, true], [40000, 20000, false],
    ]);
    expect(priced.total).toBe(250500);
  });

  it('drops a line whose product is gone or lost its price', () => {
    const unpriced = { ...shallot, price: null };
    expect(priceSale([{ productId: 'p2', unitId: 'u3', quantity: '1' }, { productId: 'zz', unitId: 'u', quantity: '1' }], [unpriced]).lines).toEqual([]);
  });

  it('builds a body with no price in it', () => {
    expect(buildSaleBody([{ productId: 'p1', unitId: 'u1', quantity: '3' }], 'qris_di_lapak')).toEqual({
      items: [{ productId: 'p1', unitId: 'u1', quantity: '3' }], paymentChannel: 'qris_di_lapak',
    });
  });

  it('names the customer only for a sale on credit', () => {
    const lines = [{ productId: 'p1', unitId: 'u1', quantity: '1' }];
    expect(buildSaleBody(lines, 'bon', 'c1')).toEqual({ items: lines, paymentChannel: 'bon', customerId: 'c1' });
    expect(buildSaleBody(lines, 'tunai', 'c1')).toEqual({ items: lines, paymentChannel: 'tunai' });
  });

  it('knows when tobacco is in the sale', () => {
    const cig = product('p3', { isTobacco: true });
    expect(hasTobacco(priceSale([{ productId: 'p3', unitId: 'p3-u', quantity: '1' }], [cig]).lines)).toBe(true);
    expect(hasTobacco(priceSale([{ productId: 'p1', unitId: 'u1', quantity: '1' }], [noodles]).lines)).toBe(false);
  });
});

describe('what can be sold', () => {
  it('names why a product cannot', () => {
    expect(unsellableReason(noodles)).toBeNull();
    expect(unsellableReason({ ...noodles, isActive: false })).toBe('Nonaktif');
    expect(unsellableReason({ ...shallot, price: null })).toBe('Belum ada harga');
    expect(unsellableReason({ ...shallot, inStock: false })).toBe('Kosong');
    expect(unsellableReason({ ...noodles, stock: '0' })).toBe('Stok habis');
    expect(unsellableReason({ ...noodles, stock: '-2' })).toBe('Stok habis');
    // Stock hidden from this person: the server decides.
    expect(unsellableReason({ ...noodles, stock: null })).toBeNull();
  });

  it('offers only units that are on and priced', () => {
    const off = { ...noodles, units: [noodles.units[0]!, { ...noodles.units[1]!, isActive: false }] };
    expect(sellableUnits(off).map((u) => u.id)).toEqual(['u1']);
  });
});

describe('cash', () => {
  it('works out the change, and nothing while the money is short', () => {
    expect(changeDue(23500, 50000)).toBe(26500);
    expect(changeDue(23500, 23500)).toBe(0);
    expect(changeDue(23500, 20000)).toBeNull();
    expect(changeDue(23500, null)).toBeNull();
  });

  it('suggests the exact amount and the notes people hand over', () => {
    expect(quickAmounts(23500)).toEqual([23500, 24000, 25000, 30000]);
    expect(quickAmounts(0)).toEqual([]);
  });
});

describe('barcodes', () => {
  const withCode = product('p9', { barcode: '8999909000012' });
  it('finds the product with exactly that code, ignoring spaces around it', () => {
    expect(findByBarcode([noodles, withCode], ' 8999909000012\n')?.id).toBe('p9');
    expect(findByBarcode([noodles, withCode], '8999909000013')).toBeNull();
    expect(findByBarcode([noodles, withCode], '8999')).toBeNull();
    expect(findByBarcode([noodles, withCode], '')).toBeNull();
  });
});

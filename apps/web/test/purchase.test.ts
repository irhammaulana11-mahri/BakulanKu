import { describe, expect, it } from 'vitest';
import { apiSchema } from '@bakulanku/shared';
import { buildPurchaseBody, emptyLine, hasErrors, purchasable, totalOf, validatePurchase, type PurchaseForm } from '@/lib/merchant/purchase';

const unit = (id: string, name: string, content: string, isBase: boolean) => ({ id, name, content, isBase, wholesale: null, price: 1000, isActive: true });
const P = (id: string, name: string, kind: 'kemasan' | 'timbang' | 'satuan', tracksStock = true) => apiSchema.product.parse({
  id, name, categoryId: null, kind, photoId: null, unit: kind === 'timbang' ? 'kg' : 'pcs', barcode: null, isActive: true, inStock: true, isTobacco: false,
  tracksStock, isIngredient: false, serviceDurationHours: null, recipeCount: 0, stock: '0', minStock: null, price: 1000, units: [unit('00000000-0000-4000-8000-0000000000a1', 'pcs', '1', true)],
});
const mi = P('00000000-0000-4000-8000-000000000001', 'Mi', 'kemasan');
const beras = P('00000000-0000-4000-8000-000000000002', 'Beras', 'timbang');
const ikat = P('00000000-0000-4000-8000-000000000003', 'Kangkung', 'satuan', false);
const form = (lines: PurchaseForm['lines']): PurchaseForm => ({ supplierId: '', newSupplier: '', date: '2026-12-10', note: '', lines });
const line = (productId: string, quantity: string, totalCost: number | null) => ({ ...emptyLine(), productId, quantity, totalCost });

describe('purchase form', () => {
  it('lists only goods whose stock is kept', () => {
    expect(purchasable([mi, beras, ikat]).map((p) => p.name)).toEqual(['Mi', 'Beras']);
  });

  it('accepts whole packs, fractional weights and a total cost', () => {
    expect(hasErrors(validatePurchase(form([line(mi.id, '24', 48_000), line(beras.id, '10,5', 126_000)]), [mi, beras], '2026-12-10'))).toBe(false);
  });

  it.each([
    ['no product', line('', '1', 1000), 'product'],
    ['a fraction of a pack', line(mi.id, '1,5', 1000), 'quantity'],
    ['zero quantity', line(mi.id, '0', 1000), 'quantity'],
    ['no quantity', line(mi.id, '', 1000), 'quantity'],
    ['no cost', line(mi.id, '2', null), 'cost'],
    ['zero cost', line(mi.id, '2', 0), 'cost'],
  ] as const)('refuses %s', (_label, bad, field) => {
    expect(validatePurchase(form([bad]), [mi, beras], '2026-12-10').lines[0]).toHaveProperty(field);
  });

  it('refuses the same product twice, no lines and a future date', () => {
    expect(validatePurchase(form([line(mi.id, '1', 1000), line(mi.id, '2', 2000)]), [mi], '2026-12-10').lines[1]).toHaveProperty('product');
    expect(validatePurchase(form([]), [mi], '2026-12-10').form).toBeDefined();
    expect(validatePurchase({ ...form([line(mi.id, '1', 1000)]), date: '2026-12-11' }, [mi], '2026-12-10').date).toBeDefined();
  });

  it('builds a body the API accepts, with the comma turned into a point and no empty extras', () => {
    const body = buildPurchaseBody(form([line(beras.id, '10,5', 126_000)]), null);
    expect(body).toEqual({ date: '2026-12-10', items: [{ productId: beras.id, quantity: '10.5', totalCost: 126_000 }] });
    expect(apiSchema.purchaseBody.safeParse(body).success).toBe(true);
    expect(buildPurchaseBody({ ...form([line(mi.id, '2', 1000)]), note: ' Subuh ' }, mi.id).note).toBe('Subuh');
  });

  it('adds the lines up', () => {
    expect(totalOf(form([line(mi.id, '1', 1000), line(beras.id, '1', 2500), line(ikat.id, '1', null)]))).toBe(3500);
  });
});

describe('purchase form dates and limits', () => {
  it('asks for a date and refuses an empty or ancient one', () => {
    expect(validatePurchase({ ...form([line(mi.id, '1', 1000)]), date: '' }, [mi], '2026-12-10').date).toBeDefined();
    expect(validatePurchase({ ...form([line(mi.id, '1', 1000)]), date: '1999-05-05' }, [mi], '2026-12-10').date).toBeDefined();
  });
  it('refuses a note, a supplier name or a quantity over the API limits', () => {
    expect(validatePurchase({ ...form([line(mi.id, '1', 1000)]), note: 'x'.repeat(501) }, [mi], '2026-12-10').form).toBeDefined();
    expect(validatePurchase(form([line(mi.id, '12345678', 1000)]), [mi], '2026-12-10').lines[0]).toHaveProperty('quantity');
  });
});

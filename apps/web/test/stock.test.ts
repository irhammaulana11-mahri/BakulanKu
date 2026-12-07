import { apiSchema } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { parseAmountInput } from '@/lib/quantity-input';
import { REASON_CHIPS, formatMovement, previewStock, toAdjustmentBody, validateAdjustment } from '@/lib/products/stock';
import { uuid } from './support/products';

describe('parseAmountInput', () => {
  it('reads comma or dot decimals for weighed goods', () => {
    expect(parseAmountInput('1,5', { fractions: true })).toEqual({ ok: true, value: '1.5' });
    expect(parseAmountInput(' 0.250 ', { fractions: true })).toEqual({ ok: true, value: '0.25' });
    expect(parseAmountInput('007', { fractions: false })).toEqual({ ok: true, value: '7' });
    expect(parseAmountInput('', { fractions: false })).toEqual({ ok: true, value: null });
  });

  it('refuses fractions for counted goods, and anything that is not a number', () => {
    expect(parseAmountInput('1,5', { fractions: false })).toEqual({ ok: false, error: 'Jumlah harus angka bulat' });
    expect(parseAmountInput('2,0', { fractions: false })).toEqual({ ok: true, value: '2' });
    expect(parseAmountInput('-3', { fractions: true })).toMatchObject({ ok: false });
    expect(parseAmountInput('1,2345', { fractions: true })).toMatchObject({ ok: false });
  });
});

describe('previewStock', () => {
  it('shows the stock after the change', () => {
    expect(previewStock('24', 'masuk', '10')).toBe('34');
    expect(previewStock('3', 'rusak', '5')).toBe('-2');
    expect(previewStock('2.5', 'penyesuaian', '1.75')).toBe('1.75');
    expect(previewStock('24', 'masuk', null)).toBeNull();
  });
});

describe('validateAdjustment', () => {
  const kemasan = { fractions: false };
  it('needs an amount above zero for goods in or damaged, and zero is fine for a recount', () => {
    expect(validateAdjustment({ kind: 'masuk', amount: '', reason: 'Kulakan' }, kemasan)).toEqual({ amount: 'Isi jumlahnya' });
    expect(validateAdjustment({ kind: 'rusak', amount: '0', reason: 'Pecah' }, kemasan)).toEqual({ amount: 'Jumlah harus lebih dari 0' });
    expect(validateAdjustment({ kind: 'penyesuaian', amount: '0', reason: 'Hitung rak' }, kemasan)).toEqual({});
    expect(validateAdjustment({ kind: 'masuk', amount: '1,5', reason: 'Kulakan' }, kemasan)).toEqual({ amount: 'Jumlah harus angka bulat' });
  });

  it('needs a reason of at least 3 letters', () => {
    expect(validateAdjustment({ kind: 'masuk', amount: '2', reason: ' ab ' }, kemasan)).toEqual({ reason: 'Tulis alasannya (minimal 3 huruf)' });
  });
});

describe('toAdjustmentBody', () => {
  const productId = uuid();
  it('maps each kind to the contract', () => {
    const goodsIn = toAdjustmentBody(productId, { kind: 'masuk', amount: '10', reason: ' Kulakan ' }, { fractions: false });
    expect(goodsIn).toEqual({ productId, kind: 'masuk', quantity: '10', reason: 'Kulakan' });
    const recount = toAdjustmentBody(productId, { kind: 'penyesuaian', amount: '2,5', reason: 'Hitung rak' }, { fractions: true });
    expect(recount).toEqual({ productId, kind: 'penyesuaian', countedQuantity: '2.5', reason: 'Hitung rak' });
    for (const body of [goodsIn, recount]) expect(apiSchema.stockAdjustmentBody.safeParse(body).success).toBe(true);
  });

  it('offers ready reasons for each kind', () => {
    expect(REASON_CHIPS.masuk).toContain('Kulakan');
    expect(REASON_CHIPS.rusak).toContain('Kedaluwarsa');
    expect(REASON_CHIPS.penyesuaian.length).toBeGreaterThan(0);
  });
});

describe('formatMovement', () => {
  it('labels the kind and signs the amount', () => {
    expect(formatMovement({ kind: 'masuk', quantity: '10' }, 'pcs')).toEqual({ label: 'Barang masuk', amount: '+10 pcs' });
    expect(formatMovement({ kind: 'keluar', quantity: '-2.5' }, 'kg')).toEqual({ label: 'Terjual', amount: '−2,5 kg' });
    expect(formatMovement({ kind: 'rusak', quantity: '-1' }, 'pcs')).toEqual({ label: 'Rusak', amount: '−1 pcs' });
    expect(formatMovement({ kind: 'penyesuaian', quantity: '3' }, 'pcs')).toEqual({ label: 'Hitung ulang', amount: '+3 pcs' });
  });
});

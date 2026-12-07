import { apiSchema } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import {
  baseUnitChoices, emptyForm, extraUnitChoices, formFromProduct, newUnit, suggestUnitPrice, toCreateBody, toPatchBody,
  validateProductForm, type FormContext, type ProductForm,
} from '@/lib/products/form';
import { product, uuid } from './support/products';

const FULL: FormContext = { access: { multiUnit: true, wholesale: true, lowStockAlert: true }, tobacco: false };
const PEMULA: FormContext = { access: { multiUnit: false, wholesale: false, lowStockAlert: false }, tobacco: false };
const CATEGORY = uuid();

function soapForm(overrides: Partial<ProductForm> = {}): ProductForm {
  return { ...emptyForm('kemasan'), name: ' Sabun Lifebuoy ', categoryId: CATEGORY, price: 4500, initialStock: '24', minStock: '6', ...overrides };
}

describe('unit choices', () => {
  it('offers quick picks per kind, and only bungkus/slop/dus for tobacco', () => {
    expect(baseUnitChoices('timbang', false)).toContain('kg');
    expect(baseUnitChoices('satuan', false)).toEqual(expect.arrayContaining(['ikat', 'butir']));
    expect(baseUnitChoices('kemasan', false)).toEqual(expect.arrayContaining(['pcs', 'sachet']));
    expect(baseUnitChoices('kemasan', true)).toEqual(['bungkus', 'slop', 'dus']);
    expect(extraUnitChoices(true).map((u) => u.name)).toEqual(['slop', 'dus']);
    expect(extraUnitChoices(false).find((u) => u.name === 'renceng')?.content).toBe('10');
  });

  it('starts a form with the first quick pick as base unit', () => {
    expect(emptyForm('kemasan').unit).toBe('pcs');
    expect(emptyForm('timbang').unit).toBe('kg');
    expect(emptyForm(null).kind).toBeNull();
  });
});

describe('suggestUnitPrice', () => {
  it('multiplies the base price by the content, in whole rupiah', () => {
    expect(suggestUnitPrice(1500, '10')).toBe(15000);
    expect(suggestUnitPrice(12000, '2.5')).toBe(30000);
    expect(suggestUnitPrice(null, '10')).toBeNull();
    expect(suggestUnitPrice(1500, '')).toBeNull();
  });
});

describe('validateProductForm', () => {
  it('asks for the kind first', () => {
    expect(validateProductForm(emptyForm(null), FULL)).toMatchObject({ kind: 'Pilih jenis barang dulu' });
  });

  it('explains each missing field in plain words', () => {
    const errors = validateProductForm({ ...emptyForm('kemasan'), name: 'a', unit: '', price: null }, FULL);
    expect(errors).toMatchObject({
      name: 'Nama barang minimal 2 huruf', unit: 'Pilih satuan', price: 'Isi harga jual',
    });
  });

  it('allows fractions only for weighed goods', () => {
    expect(validateProductForm(soapForm({ initialStock: '1,5' }), FULL)).toMatchObject({ initialStock: 'Jumlah harus angka bulat' });
    const rice = { ...emptyForm('timbang'), name: 'Beras curah', price: 13000, tracksStock: true, initialStock: '12,5' };
    expect(validateProductForm(rice, FULL)).toEqual({});
  });

  it('refuses tobacco units outside bungkus, slop and dus', () => {
    const cigarettes = soapForm({ name: 'Rokok Surya', unit: 'batang' });
    expect(validateProductForm(cigarettes, { ...FULL, tobacco: true })).toMatchObject({
      unit: 'Rokok hanya boleh dijual per bungkus, slop, atau dus',
    });
    const slop = { ...newUnit(), name: 'ketengan', content: '1', price: 2000 };
    expect(validateProductForm(soapForm({ unit: 'bungkus', units: [slop] }), { ...FULL, tobacco: true }))
      .toMatchObject({ 'units.0.name': 'Rokok hanya boleh dijual per bungkus, slop, atau dus' });
  });

  it('checks extra units: name, content, price and duplicates', () => {
    const units = [
      { ...newUnit(), name: '', content: '0', price: null },
      { ...newUnit(), name: 'PCS', content: '10', price: 40000 },
    ];
    expect(validateProductForm(soapForm({ units }), FULL)).toMatchObject({
      'units.0.name': 'Isi nama satuan', 'units.0.content': 'Isi harus lebih dari 0', 'units.0.price': 'Isi harga',
      'units.1.name': 'Nama satuan tidak boleh sama',
    });
  });

  it('wants a wholesale price that is cheaper, with a minimum amount', () => {
    const errors = validateProductForm(soapForm({ wholesale: { price: 5000, minQuantity: '' } }), FULL);
    expect(errors).toMatchObject({
      'wholesale.price': 'Harga grosir harus lebih murah dari harga biasa', 'wholesale.minQuantity': 'Isi jumlah minimal',
    });
  });
});

describe('toCreateBody', () => {
  it('maps a packaged product with stock to a valid request', () => {
    const body = toCreateBody(soapForm(), FULL);
    expect(body).toEqual({
      name: 'Sabun Lifebuoy', categoryId: CATEGORY, kind: 'kemasan', unit: 'pcs', price: 4500,
      initialStock: '24', minStock: '6',
    });
    expect(apiSchema.productBody.safeParse(body).success).toBe(true);
  });

  it('leaves out what the plan does not have, even if the form still holds it', () => {
    const form = soapForm({
      wholesale: { price: 4000, minQuantity: '12' },
      units: [{ ...newUnit(), name: 'Renceng', content: '10', price: 42000 }],
    });
    expect(toCreateBody(form, PEMULA)).toEqual({
      name: 'Sabun Lifebuoy', categoryId: CATEGORY, kind: 'kemasan', unit: 'pcs', price: 4500, initialStock: '24',
    });
    const full = toCreateBody(form, FULL);
    expect(full).toMatchObject({
      wholesale: { price: 4000, minQuantity: '12' },
      units: [{ name: 'renceng', content: '10', price: 42000 }],
    });
    expect(apiSchema.productBody.safeParse(full).success).toBe(true);
  });

  it('turns on stock for weighed goods only when asked, and skips empty or zero stock', () => {
    const chili = { ...emptyForm('timbang'), name: 'Cabai rawit', price: 60000 };
    expect(toCreateBody(chili, FULL)).toEqual({ name: 'Cabai rawit', kind: 'timbang', unit: 'kg', price: 60000 });
    const tracked = toCreateBody({ ...chili, tracksStock: true, initialStock: '2,5', minStock: '' }, FULL);
    expect(tracked).toEqual({ name: 'Cabai rawit', kind: 'timbang', unit: 'kg', price: 60000, tracksStock: true, initialStock: '2.5' });
    expect(toCreateBody(soapForm({ initialStock: '0', minStock: '' }), FULL)).not.toHaveProperty('initialStock');
  });
});

describe('toPatchBody', () => {
  const rencengId = uuid();
  const oldDusId = uuid();
  const soap = product({
    name: 'Sabun Lifebuoy', kind: 'kemasan', unit: 'pcs', categoryId: CATEGORY, tracksStock: true, stock: '24', minStock: '6', price: 4500,
    units: [
      { id: uuid(), name: 'pcs', content: '1', isBase: true, wholesale: null, price: 4500, isActive: true },
      { id: rencengId, name: 'renceng', content: '10', isBase: false, wholesale: null, price: 42000, isActive: true },
      { id: oldDusId, name: 'dus', content: '40', isBase: false, wholesale: null, price: 160000, isActive: false },
    ],
  });

  it('sends nothing when nothing changed', () => {
    expect(toPatchBody(formFromProduct(soap), soap, FULL)).toBeNull();
  });

  it('sends only the changed fields', () => {
    const form = { ...formFromProduct(soap), price: 5000, isActive: false, minStock: '' };
    const body = toPatchBody(form, soap, FULL);
    expect(body).toEqual({ price: 5000, isActive: false, minStock: null });
    expect(apiSchema.productPatchBody.safeParse(body).success).toBe(true);
  });

  it('sends the price with a new kind', () => {
    const chili = product({ price: 60000 });
    expect(toPatchBody({ ...formFromProduct(chili), kind: 'satuan' }, chili, FULL)).toEqual({ kind: 'satuan', price: 60000 });
  });

  it('switches removed units off, re-uses a switched-off unit of the same name, and adds new ones', () => {
    const form = formFromProduct(soap);
    expect(form.units.map((u) => u.name)).toEqual(['renceng']); // switched-off units stay hidden
    form.units = [
      { ...newUnit(), name: 'dus', content: '40', price: 165000 },
      { ...newUnit(), name: 'pak', content: '5', price: 21000 },
    ];
    const body = toPatchBody(form, soap, FULL);
    expect(body).toEqual({
      units: [
        { id: oldDusId, name: 'dus', content: '40', price: 165000, isActive: true },
        { name: 'pak', content: '5', price: 21000 },
        { id: rencengId, name: 'renceng', content: '10', price: 42000, isActive: false },
      ],
    });
    expect(apiSchema.productPatchBody.safeParse(body).success).toBe(true);
  });

  it('never sends units or wholesale when the plan has lost them, so the request is not refused', () => {
    const form = formFromProduct(soap);
    form.units = [];
    form.wholesale = { price: 4000, minQuantity: '12' };
    form.name = 'Sabun Lifebuoy Merah';
    expect(toPatchBody(form, soap, PEMULA)).toEqual({ name: 'Sabun Lifebuoy Merah' });
  });
});

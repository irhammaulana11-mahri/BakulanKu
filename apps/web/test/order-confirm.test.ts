import { describe, expect, it } from 'vitest';
import { confirmBody, initialChoices, linePreview, substituteOptions, totalPreview, type Choices } from '@/lib/orders/confirm';
import { order, orderLine } from './support/orders';
import { product, uuid } from './support/products';

const cabai = product({ name: 'Cabai rawit', price: 60000 });
const bawang = product({
  name: 'Bawang merah', price: 40000,
  units: [{ id: uuid(), name: 'kg', content: '1', isBase: true, wholesale: { price: 35000, minQuantity: '5' }, price: null, isActive: true }],
});
const sabun = product({
  name: 'Sabun', kind: 'kemasan', unit: 'pcs', price: 4500,
  units: [
    { id: uuid(), name: 'pcs', content: '1', isBase: true, wholesale: null, price: 4500, isActive: true },
    { id: uuid(), name: 'lusin', content: '12', isBase: false, wholesale: null, price: 51000, isActive: true },
    { id: uuid(), name: 'dus', content: '48', isBase: false, wholesale: null, price: null, isActive: true },
  ],
});
const catalog = [cabai, bawang, sabun];

const lineFor = (p: typeof cabai, unit = 0, overrides = {}) => orderLine({
  productId: p.id, unitId: p.units[unit]!.id, productName: p.name, unit: p.units[unit]!.name, ...overrides,
});

describe('starting choices', () => {
  it('start from what the buyer asked for, written the Indonesian way', () => {
    const line = lineFor(cabai, 0, { requestedQuantity: '0.25' });
    expect(initialChoices(order({ items: [line] }))).toEqual({ [line.id]: { status: 'tersedia', quantity: '0,25' } });
  });
});

describe('line preview', () => {
  it('prices a weighed line at today’s price, rounded to Rp100', () => {
    const line = lineFor(cabai, 0, { unitPrice: 55000 });
    // 0.255 kg × 60.000 = 15.300
    expect(linePreview(line, { status: 'tersedia', quantity: '0,255' }, catalog)).toMatchObject({ total: 15300, weighed: true });
  });

  it('applies the wholesale price from its minimum', () => {
    const line = lineFor(bawang);
    expect(linePreview(line, { status: 'tersedia', quantity: '5' }, catalog).total).toBe(175000);
    expect(linePreview(line, { status: 'tersedia', quantity: '4,95' }, catalog).total).toBe(198000);
  });

  it('keeps the ordered price when the product is gone from the list', () => {
    const line = orderLine({ unitPrice: 12000 });
    expect(linePreview(line, { status: 'tersedia', quantity: '2' }, catalog).total).toBe(24000);
  });

  it('has no total, only a reason, for an amount the server would refuse', () => {
    const line = lineFor(sabun);
    expect(linePreview(line, { status: 'tersedia', quantity: '1,5' }, catalog)).toMatchObject({ total: null, error: 'Jumlah harus angka bulat' });
    expect(linePreview(line, { status: 'tersedia', quantity: '' }, catalog).total).toBeNull();
    expect(linePreview(line, { status: 'tersedia', quantity: '0' }, catalog).total).toBeNull();
  });

  it('answers a number too big to send with a message instead of crashing', () => {
    // Easy to do: the price typed into the amount field.
    expect(linePreview(lineFor(cabai), { status: 'tersedia', quantity: '10000000' }, catalog))
      .toMatchObject({ total: null, amount: null, error: 'Angkanya terlalu besar' });
    const mahal = product({ price: 2_000_000_000 });
    expect(linePreview(lineFor(mahal), { status: 'tersedia', quantity: '9999999' }, [mahal]))
      .toMatchObject({ total: null, error: 'Angkanya terlalu besar' });
  });

  it('shows the unit price that is really applied', () => {
    expect(linePreview(lineFor(bawang), { status: 'tersedia', quantity: '5' }, catalog).price).toBe(35000);
    expect(linePreview(lineFor(bawang), { status: 'tersedia', quantity: '4' }, catalog).price).toBe(40000);
  });

  it('counts nothing for a sold-out line and prices a substitute by its own unit', () => {
    const line = lineFor(cabai);
    expect(linePreview(line, { status: 'habis' }, catalog).total).toBe(0);
    expect(linePreview(line, { status: 'diganti', productId: sabun.id, unitId: sabun.units[1]!.id, quantity: '2' }, catalog).total)
      .toBe(102000);
  });
});

describe('total preview', () => {
  it('adds the lines up, and is unknown while one amount is not usable', () => {
    const lines = [lineFor(cabai), lineFor(sabun)];
    const choices: Choices = {
      [lines[0]!.id]: { status: 'tersedia', quantity: '0,5' }, [lines[1]!.id]: { status: 'tersedia', quantity: '2' },
    };
    expect(totalPreview(lines, choices, catalog)).toBe(39000);
    choices[lines[1]!.id] = { status: 'tersedia', quantity: '' };
    expect(totalPreview(lines, choices, catalog)).toBeNull();
  });
});

describe('what is sent', () => {
  it('turns typed amounts into decimal strings and never sends a price', () => {
    const lines = [lineFor(cabai), lineFor(sabun), lineFor(bawang)];
    expect(confirmBody(lines, {
      [lines[0]!.id]: { status: 'tersedia', quantity: '0,60' },
      [lines[1]!.id]: { status: 'habis' },
      [lines[2]!.id]: { status: 'diganti', productId: cabai.id, unitId: cabai.units[0]!.id, quantity: '1' },
    }, catalog)).toEqual({ items: [
      { itemId: lines[0]!.id, status: 'tersedia', finalQuantity: '0.6' },
      { itemId: lines[1]!.id, status: 'habis' },
      { itemId: lines[2]!.id, status: 'diganti', productId: cabai.id, unitId: cabai.units[0]!.id, finalQuantity: '1' },
    ] });
  });

  it('is nothing while an amount is not usable', () => {
    const line = lineFor(sabun);
    expect(confirmBody([line], { [line.id]: { status: 'tersedia', quantity: '1,5' } }, catalog)).toBeNull();
  });
});

describe('substitute options', () => {
  it('offer other units that have a price, never the same one, tobacco or inactive goods', () => {
    const rokok = product({ name: 'Rokok', kind: 'kemasan', isTobacco: true });
    const lama = product({ name: 'Lama', isActive: false });
    const options = substituteOptions([...catalog, rokok, lama], lineFor(sabun), '');
    expect(options.map((o) => `${o.name}/${o.unit}`)).toEqual(['Cabai rawit/kg', 'Bawang merah/kg', 'Sabun/lusin']);
  });

  it('can be searched by name', () => {
    expect(substituteOptions(catalog, lineFor(cabai), 'baw').map((o) => o.name)).toEqual(['Bawang merah']);
  });
});

import { apiSchema } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import {
  canStepPrice, changedPrices, checkPrice, checkedCount, initialDrafts, priceTrend, stepDraft, stepPrice,
} from '@/lib/products/daily-prices';
import { formatRupiahInput, parseRupiahInput } from '@/lib/rupiah-input';
import { uuid } from './support/products';

describe('stepPrice', () => {
  it('moves the price by the step, literally', () => {
    expect(stepPrice(38000, 1000)).toBe(39000);
    expect(stepPrice(38000, -500)).toBe(37500);
    expect(stepPrice(38250, 1000)).toBe(39250);
  });

  it('starts from zero when there is no price yet', () => {
    expect(stepPrice(null, 1000)).toBe(1000);
    expect(canStepPrice(null, -500)).toBe(false);
  });

  it('never goes under Rp100', () => {
    expect(canStepPrice(1000, -1000)).toBe(false);
    expect(stepPrice(1000, -1000)).toBe(1000);
    expect(canStepPrice(600, -500)).toBe(true);
    expect(stepPrice(600, -500)).toBe(100);
  });
});

const list = apiSchema.dailyPriceList.parse({
  date: '2026-12-07',
  items: [
    { productId: uuid(), name: 'Bawang merah', unit: 'kg', price: 36000, previousPrice: 36000, checkedToday: false },
    { productId: uuid(), name: 'Cabai rawit', unit: 'kg', price: 60000, previousPrice: 58000, checkedToday: true },
    { productId: uuid(), name: 'Kangkung', unit: 'ikat', price: null, previousPrice: null, checkedToday: false },
  ],
});
const [onion, chili, kangkung] = list.items as [typeof list.items[0], typeof list.items[0], typeof list.items[0]];

describe('drafts', () => {
  it('start from the server: price and checked mark', () => {
    const drafts = initialDrafts(list);
    expect(drafts[onion.productId]).toEqual({ price: 36000, checked: false });
    expect(drafts[chili.productId]).toEqual({ price: 60000, checked: true });
    expect(checkedCount(drafts)).toBe(1);
  });

  it('a step changes the price and marks the row checked', () => {
    const drafts = stepDraft(initialDrafts(list), onion.productId, 1000);
    expect(drafts[onion.productId]).toEqual({ price: 37000, checked: true });
    expect(checkedCount(drafts)).toBe(2);
  });

  it('only sends rows that changed or were newly checked', () => {
    let drafts = initialDrafts(list);
    expect(changedPrices(list, drafts)).toEqual([]);
    drafts = checkPrice(drafts, onion.productId); // same price, now checked today
    drafts = stepDraft(drafts, chili.productId, -1000);
    drafts = stepDraft(drafts, kangkung.productId, 1000);
    const body = { items: changedPrices(list, drafts) };
    expect(body.items).toEqual([
      { productId: onion.productId, price: 36000 },
      { productId: chili.productId, price: 59000 },
      { productId: kangkung.productId, price: 1000 },
    ]);
    expect(apiSchema.dailyPriceBody.safeParse(body).success).toBe(true);
  });

  it('cannot check a row that has no price', () => {
    const drafts = checkPrice(initialDrafts(list), kangkung.productId);
    expect(drafts[kangkung.productId]!.checked).toBe(false);
    expect(changedPrices(list, drafts)).toEqual([]);
  });
});

describe('priceTrend', () => {
  it('compares the checked price with yesterday', () => {
    expect(priceTrend({ price: 36000, checked: false }, 36000)).toBe('belum');
    expect(priceTrend({ price: 38000, checked: true }, 36000)).toBe('naik');
    expect(priceTrend({ price: 35000, checked: true }, 36000)).toBe('turun');
    expect(priceTrend({ price: 36000, checked: true }, 36000)).toBe('sama');
    expect(priceTrend({ price: 36000, checked: true }, null)).toBe('dicek');
  });
});

describe('rupiah input', () => {
  it('keeps digits only and reads a whole rupiah number', () => {
    expect(parseRupiahInput('Rp38.000')).toBe(38000);
    expect(parseRupiahInput('0012 500')).toBe(12500);
    expect(parseRupiahInput('')).toBeNull();
    expect(parseRupiahInput('abc')).toBeNull();
    expect(parseRupiahInput('1234567890123456')).toBe(123456789012); // capped at 12 digits
  });

  it('writes thousands with dots', () => {
    expect(formatRupiahInput(38000)).toBe('38.000');
    expect(formatRupiahInput(500)).toBe('500');
    expect(formatRupiahInput(null)).toBe('');
  });
});

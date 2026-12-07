/** "Harga hari ini": step prices with ±500/±1rb, mark them checked, save the changed ones at once. */
import type { ResponseOf } from '@/lib/api';

export type DailyPriceList = ResponseOf<'listDailyPrices'>;

export const PRICE_STEPS = [-1000, -500, 500, 1000] as const;
/** The smallest coin; a step never goes below it. */
export const MIN_PRICE = 100;

export interface PriceDraft {
  price: number | null;
  checked: boolean;
}
export type Drafts = Record<string, PriceDraft>;

export function canStepPrice(price: number | null, delta: number): boolean {
  return (price ?? 0) + delta >= MIN_PRICE;
}

export function stepPrice(price: number | null, delta: number): number | null {
  return canStepPrice(price, delta) ? (price ?? 0) + delta : price;
}

export function initialDrafts(list: DailyPriceList): Drafts {
  return Object.fromEntries(list.items.map((i) => [i.productId, { price: i.price, checked: i.checkedToday }]));
}

/** A step changes the price and counts as checking it. */
export function stepDraft(drafts: Drafts, productId: string, delta: number): Drafts {
  const draft = drafts[productId];
  if (!draft || !canStepPrice(draft.price, delta)) return drafts;
  return { ...drafts, [productId]: { price: stepPrice(draft.price, delta), checked: true } };
}

/** Typed price; empty input clears it. */
export function setDraftPrice(drafts: Drafts, productId: string, price: number | null): Drafts {
  if (!drafts[productId]) return drafts;
  return { ...drafts, [productId]: { price, checked: price !== null } };
}

/** "Harga masih benar": confirm today's price without changing it. */
export function checkPrice(drafts: Drafts, productId: string): Drafts {
  const draft = drafts[productId];
  if (!draft || draft.price === null || draft.checked) return drafts;
  return { ...drafts, [productId]: { ...draft, checked: true } };
}

export function checkedCount(drafts: Drafts): number {
  return Object.values(drafts).filter((d) => d.checked).length;
}

/** Rows to send: price changed, or newly checked. Sending an unchanged price marks it checked today. */
export function changedPrices(list: DailyPriceList, drafts: Drafts): { productId: string; price: number }[] {
  return list.items.flatMap((item) => {
    const draft = drafts[item.productId];
    if (!draft || draft.price === null || draft.price < 1) return [];
    const changed = draft.price !== item.price || (draft.checked && !item.checkedToday);
    return changed ? [{ productId: item.productId, price: draft.price }] : [];
  });
}

export type PriceTrend = 'belum' | 'naik' | 'turun' | 'sama' | 'dicek';

export const TREND_LABELS: Record<PriceTrend, string> = {
  belum: 'Belum dicek', naik: 'Naik', turun: 'Turun', sama: 'Sama', dicek: 'Sudah dicek',
};

export function priceTrend(draft: PriceDraft, previousPrice: number | null): PriceTrend {
  if (!draft.checked || draft.price === null) return 'belum';
  if (previousPrice === null) return 'dicek';
  if (draft.price > previousPrice) return 'naik';
  return draft.price < previousPrice ? 'turun' : 'sama';
}

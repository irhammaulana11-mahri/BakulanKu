import type { ResponseOf } from '@/lib/api';

export type Result = ResponseOf<'searchStores'>;
export type Item = Result['items'][number];

/** Market, city and stall in one line, leaving out what is missing. */
export function storeLocationText(item: Item): string {
  return [item.marketName, item.city && item.marketName ? item.city : null, item.stall ? item.stall : null]
    .filter(Boolean)
    .join(' · ');
}

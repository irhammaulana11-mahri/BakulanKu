import { type DailyPriceList, type PriceTrend } from '@/lib/products/daily-prices';

export const TREND_TONES: Record<PriceTrend, 'neutral' | 'warning' | 'success'> = {
  belum: 'neutral', naik: 'warning', turun: 'success', sama: 'success', dicek: 'success',
};

export const stepLabel = (delta: number) => `${delta > 0 ? '+' : '−'}${Math.abs(delta) >= 1000 ? `${Math.abs(delta) / 1000}rb` : Math.abs(delta)}`;

/** "Senin, 7 Desember" for a plain date, without shifting it to another day. */
export function dayLabel(date: string) {
  return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));
}

export type Item = DailyPriceList['items'][number];

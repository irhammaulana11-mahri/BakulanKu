import { formatRupiah } from '@bakulanku/shared';

/** A product's share of all sales of the period, in whole percent. Something that sold is never shown as 0%. */
export function shareLabel(sales: number, totalSales: number): string {
  if (totalSales <= 0) return '0%';
  const percent = Math.round((sales / totalSales) * 100);
  return percent === 0 && sales > 0 ? 'kurang dari 1%' : `${percent}%`;
}

export const quantityLabel = (quantity: string, unit: string) => `${quantity.replace('.', ',')} ${unit}`;

/** What a product earned; `null` means some of its sales have no known cost, so no profit is claimed. */
export function profitLabel(profit: number | null): string {
  if (profit === null) return 'Untung belum lengkap (ada modal yang belum diketahui)';
  return profit < 0 ? `Rugi ${formatRupiah(-profit)}` : `Untung ${formatRupiah(profit)}`;
}

import { formatStock, parseStock } from '@bakulanku/shared';
import { type ResponseOf } from '@/lib/api';

export type StockReportItem = ResponseOf<'getStockReport'>['items'][number];

export function formatStockNumber(value: string, signed = false): string {
  const thousandths = parseStock(value);
  const formatted = formatStock(thousandths).replace('.', ',');
  if (signed && thousandths > 0n) return `+${formatted}`;
  return formatted;
}

export function monthBounds(month: string, today: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  const from = `${month}-01`;
  const monthEnd = `${month}-${String(lastDay).padStart(2, '0')}`;
  return { from, to: monthEnd > today ? today : monthEnd };
}

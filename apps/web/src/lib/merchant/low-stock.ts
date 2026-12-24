import { formatStockAmount } from '@/lib/products/list';

interface Counts { emptyCount: number; lowCount: number }
interface Item { unit: string; onHand: string; minimum: string | null; level: 'habis' | 'menipis' }

/** "3 barang habis, 2 hampir habis", leaving out the part that is zero. */
export function lowStockHeadline({ emptyCount, lowCount }: Counts): string {
  const parts = [emptyCount > 0 && `${emptyCount} barang habis`, lowCount > 0 && `${lowCount} barang hampir habis`].filter(Boolean);
  return parts.join(', ');
}

/** What the owner needs to see beside a name: "Habis", or what is left against the limit they set. */
export function lowStockLine({ level, unit, onHand, minimum }: Item): string {
  if (level === 'habis') return 'Habis';
  const left = `Sisa ${formatStockAmount(onHand, unit)}`;
  return minimum === null ? left : `${left} (batas ${formatStockAmount(minimum, unit)})`;
}

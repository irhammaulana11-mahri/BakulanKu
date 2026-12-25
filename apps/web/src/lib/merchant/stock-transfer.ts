import type { ResponseOf } from '@/lib/api';

export type StallStock = ResponseOf<'getStallStock'>['stalls'][number];
export type StallGood = StallStock['items'][number];

export interface TransferLine {
  fromProductId: string;
  /** Empty until the good is chosen or copied in the destination stall. */
  toProductId: string;
  quantity: string;
}

export const emptyLine = (): TransferLine => ({ fromProductId: '', toProductId: '', quantity: '' });

const same = (a: string, b: string) => a.trim().toLocaleLowerCase('id-ID') === b.trim().toLocaleLowerCase('id-ID');

/** The destination good that is plainly the same one: same name and same base unit. Anything less sure is left for the owner to pick. */
export function suggestMatch(source: Pick<StallGood, 'name' | 'unit'>, candidates: StallGood[]): StallGood | null {
  const found = candidates.filter((good) => same(good.name, source.name) && same(good.unit, source.unit));
  return found.length === 1 ? found[0]! : null;
}

/** Candidates for the destination: only goods counted in the same base unit can receive. */
export const receivers = (source: Pick<StallGood, 'unit'>, candidates: StallGood[]) => candidates.filter((good) => same(good.unit, source.unit));

const AMOUNT = /^\d{1,9}([.,]\d{1,3})?$/;
export const normalizeAmount = (text: string) => text.trim().replace(',', '.');

/** What is wrong with one line, in everyday words; undefined when it can go. */
export function lineError(line: TransferLine, source: StallGood | undefined): string | undefined {
  if (!source) return 'Pilih barangnya.';
  if (!line.toProductId) return 'Pilih barang tujuan, atau salin dulu ke lapak tujuan.';
  const text = normalizeAmount(line.quantity);
  if (!AMOUNT.test(text)) return 'Isi jumlah dengan angka, paling banyak tiga angka di belakang koma.';
  const quantity = Number(text);
  if (!(quantity > 0)) return 'Jumlah harus lebih dari nol.';
  if (source.kind !== 'timbang' && !Number.isInteger(quantity)) return `${source.name} dihitung per buah, jadi jumlahnya harus bulat.`;
  if (quantity > Number(source.onHand)) return `Stok ${source.name} di lapak asal hanya ${source.onHand} ${source.unit}.`;
  return undefined;
}

export const levelText = (level: StallGood['level']) => (level === 'habis' ? 'Habis' : level === 'menipis' ? 'Menipis' : '');

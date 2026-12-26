export type CountFilter = 'semua' | 'belum' | 'sudah' | 'selisih';
export type HistoryFilter = 'semua' | 'selesai' | 'berjalan';

export function diffTone(difference: string | null): 'neutral' | 'success' | 'warning' {
  if (difference === null) return 'neutral';
  if (/^-?0(\.0+)?$/.test(difference)) return 'success';
  return 'warning';
}

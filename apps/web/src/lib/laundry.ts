import { ITEM_PIECE_COUNT_MAX } from '@bakulanku/shared';

/** Reads the "Jumlah potong" field: a whole number from 1 to the limit, or null when it is empty or not valid (then the count is left out). */
export function parsePieceCount(text: string): number | null {
  const raw = text.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const count = Number(raw);
  return Number.isSafeInteger(count) && count >= 1 && count <= ITEM_PIECE_COUNT_MAX ? count : null;
}

import { describe, expect, it } from 'vitest';
import { parsePieceCount } from '@/lib/laundry';

describe('parsePieceCount', () => {
  it('reads a whole number from 1 to 9999, ignoring spaces around it', () => {
    expect(parsePieceCount('12')).toBe(12);
    expect(parsePieceCount('  7 ')).toBe(7);
    expect(parsePieceCount('1')).toBe(1);
    expect(parsePieceCount('9999')).toBe(9999);
  });

  it('gives null for an empty field, so the count is left out', () => {
    expect(parsePieceCount('')).toBeNull();
    expect(parsePieceCount('   ')).toBeNull();
  });

  it('gives null for anything that is not a whole number in range', () => {
    for (const text of ['0', '10000', '-3', '2.5', '2,5', 'dua', '1e3', '12 potong', '０１']) {
      expect(parsePieceCount(text), text).toBeNull();
    }
  });
});

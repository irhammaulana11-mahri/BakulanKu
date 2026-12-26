import { describe, expect, it } from 'vitest';
import { getProductInitials } from '@/lib/products/initials';

describe('getProductInitials', () => {
  it('takes the first letter of the first two words', () => {
    expect(getProductInitials('Cabai rawit')).toBe('CR');
    expect(getProductInitials('  kopi   sachet  hitam ')).toBe('KS');
  });

  it('takes the first two letters of a single word, so Kasir and the product list show the same tile', () => {
    expect(getProductInitials('Kangkung')).toBe('KA');
    expect(getProductInitials('x')).toBe('X');
  });

  it('gives a question mark for a blank name', () => {
    expect(getProductInitials('')).toBe('?');
    expect(getProductInitials('   ')).toBe('?');
  });
});

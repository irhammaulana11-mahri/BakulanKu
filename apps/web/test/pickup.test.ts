import { describe, expect, it } from 'vitest';
import { cleanPickupCode } from '@/lib/orders/pickup';

describe('typing the pickup code', () => {
  it('keeps four digits and nothing else', () => {
    expect(cleanPickupCode('4821')).toBe('4821');
    expect(cleanPickupCode(' 48-21 ')).toBe('4821');
    expect(cleanPickupCode('048213')).toBe('0482');
    expect(cleanPickupCode('abc')).toBe('');
  });
});

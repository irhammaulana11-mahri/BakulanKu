import { describe, expect, it } from 'vitest';
import { normalizePhone, phoneSchema } from '../src/phone';
import { RESERVED_SLUGS, slugSchema } from '../src/slug';

describe('phone', () => {
  it.each(['0812-3456-2210', '+62 812 3456 2210', '6281234562210', '081234562210'])('normalizes %s', (input) => {
    expect(normalizePhone(input)).toBe('+6281234562210');
  });
  it.each(['', '12345', '+1 415 555 0100', '0812', '08123456789012345', 'abc081234562210'])('rejects %s', (input) => {
    expect(phoneSchema.safeParse(input).success).toBe(false);
  });
});

describe('slug', () => {
  it('accepts lowercase words joined by dashes', () => expect(slugSchema.safeParse('sayur-bu-siti').success).toBe(true));
  it.each(['Sayur', 'a', '-x-', 'a--b', 'a b', 'ab/..', 'x'.repeat(61)])('rejects %s', (s) => {
    expect(slugSchema.safeParse(s).success).toBe(false);
  });
  it.each(['aplikasi', 'unduh'])('keeps the Android download path %s for the app', (s) => {
    expect(slugSchema.safeParse(s).success).toBe(false);
  });
  it('rejects every app route', () => {
    for (const s of RESERVED_SLUGS) expect(slugSchema.safeParse(s).success).toBe(false);
  });
});

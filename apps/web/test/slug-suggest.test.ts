import { slugSchema } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { slugError, suggestSlug } from '@/lib/slug-suggest';

describe('suggestSlug', () => {
  it.each([
    ['Sayur Bu Sri', 'sayur-bu-sri'],
    ['  Toko  "Pak Joko" & Anak! ', 'toko-pak-joko-anak'],
    ['Warung Café Émak', 'warung-cafe-emak'],
    ['Bu', 'toko-bu'],
    ['Admin', 'toko-admin'],
    ['###', 'toko-baru'],
  ])('%s becomes %s', (name, slug) => {
    expect(suggestSlug(name)).toBe(slug);
  });

  it('always suggests a link the API accepts, also for very long names', () => {
    for (const name of ['a '.repeat(80), 'x'.repeat(80), `${'y'.repeat(59)} z`, '', '12']) {
      expect(slugSchema.safeParse(suggestSlug(name)).success).toBe(true);
    }
  });
});

describe('slugError', () => {
  it('explains in Indonesian why a link cannot be used', () => {
    expect(slugError('sayur-bu-sri')).toBeUndefined();
    expect(slugError('ab')).toBe('Link toko minimal 3 huruf.');
    expect(slugError('a'.repeat(61))).toBe('Link toko paling panjang 60 huruf.');
    expect(slugError('Sayur Sri')).toBe('Link toko hanya boleh huruf kecil, angka, dan tanda hubung.');
    expect(slugError('sayur-')).toBe('Link toko hanya boleh huruf kecil, angka, dan tanda hubung.');
    expect(slugError('admin')).toBe('Link toko ini sudah dipakai. Pilih link lain.');
  });
});

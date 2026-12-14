import { describe, expect, it } from 'vitest';
import { slugCandidates, slugSchema, suggestSlug } from '../src/slug';

describe('store links', () => {
  it('makes a link from a name: plain letters, hyphens, and never a link the contract refuses', () => {
    expect(suggestSlug('Sayur Segar Bu Siti')).toBe('sayur-segar-bu-siti');
    expect(suggestSlug('  Warung  Pak   Joko!! ')).toBe('warung-pak-joko');
    expect(suggestSlug('Kopi Ñandú Café')).toBe('kopi-nandu-cafe');
    expect(suggestSlug('Cari')).toBe('toko-cari');
    expect(suggestSlug('!!')).toBe('toko-baru');
    expect(suggestSlug('x'.repeat(100)).length).toBeLessThanOrEqual(60);
  });

  it('lists candidates best first, each one valid and none twice', () => {
    const list = slugCandidates('Sayur Bu Siti', { market: 'Pasar Wage', stall: 'B-12', city: 'Purwokerto' });
    expect(list.slice(0, 4)).toEqual(['sayur-bu-siti', 'sayur-bu-siti-pasar-wage', 'sayur-bu-siti-b-12', 'sayur-bu-siti-purwokerto']);
    expect(list).toContain('sayur-bu-siti-2');
    expect(new Set(list).size).toBe(list.length);
    expect(list.every((slug) => slugSchema.safeParse(slug).success)).toBe(true);
  });

  it('copes with no hints and with a very long name', () => {
    expect(slugCandidates('Toko Kecil', {})[0]).toBe('toko-kecil');
    for (const slug of slugCandidates('a'.repeat(80), { market: 'Pasar Besar Sekali Namanya', stall: 'Blok C 12' })) expect(slug.length).toBeLessThanOrEqual(60);
  });
});

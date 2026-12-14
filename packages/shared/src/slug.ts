import { z } from 'zod';

/** Top-level web paths. A store may not take one of these as its link. */
export const RESERVED_SLUGS = [
  'admin', 'aplikasi', 'api', 'akun', 'bantuan', 'beranda', 'bon', 'cari', 'contoh-ui', 'daftar', 'harga', 'icons', 'kebijakan-privasi',
  'koordinator', 'lacak', 'masuk', 'offline', 'pedagang', 'pesanan', 'syarat-layanan', 'toko', 'unduh',
] as const;

export const slugSchema = z
  .string()
  .min(3)
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Link toko hanya boleh huruf kecil, angka, dan tanda hubung')
  .refine((slug) => !(RESERVED_SLUGS as readonly string[]).includes(slug), 'Link toko sudah dipakai');

const MAX_SLUG = 60;
const trimHyphens = (value: string) => value.replace(/^-+|-+$/g, '');
const plain = (text: string) => trimHyphens(text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'));

/** A store link from the store name, always one the contract accepts. The admin may change it. */
export function suggestSlug(storeName: string): string {
  const slug = trimHyphens(plain(storeName).slice(0, MAX_SLUG));
  if (slugSchema.safeParse(slug).success) return slug;
  // Too short, or one of the site's own paths.
  return slug ? `toko-${slug}` : 'toko-baru';
}

/**
 * Links to try for a store, best first: the name alone, then the name with its market, with its stall, with its city, then numbered.
 * Every one is valid by the contract; the caller drops the ones that are taken.
 */
export function slugCandidates(storeName: string, hints: { market?: string | null; stall?: string | null; city?: string | null }): string[] {
  const base = suggestSlug(storeName);
  const withHint = (hint: string | null | undefined) => {
    const extra = hint ? plain(hint) : '';
    return extra ? trimHyphens(`${base}-${extra}`.slice(0, MAX_SLUG)) : '';
  };
  const list = [base, withHint(hints.market), withHint(hints.stall), withHint(hints.city), withHint(`${hints.market ?? ''} ${hints.stall ?? ''}`)];
  for (let n = 2; n <= 9; n += 1) list.push(trimHyphens(`${base.slice(0, MAX_SLUG - 2)}-${n}`));
  return [...new Set(list.filter((slug) => slug.length > 0 && slugSchema.safeParse(slug).success))];
}

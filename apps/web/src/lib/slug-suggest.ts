import { RESERVED_SLUGS, slugSchema } from '@bakulanku/shared';

const MAX = 60;
const trimHyphens = (value: string) => value.replace(/^-+|-+$/g, '');

/** A store link from the store name, always one the contract accepts. The admin may change it. */
export function suggestSlug(storeName: string): string {
  const plain = storeName.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const slug = trimHyphens(trimHyphens(plain.replace(/[^a-z0-9]+/g, '-')).slice(0, MAX));
  if (slugSchema.safeParse(slug).success) return slug;
  // Too short, or one of the site's own paths.
  return slug ? `toko-${slug}` : 'toko-baru';
}

/** Why the contract would refuse this link, in words for the admin. */
export function slugError(slug: string): string | undefined {
  if (slugSchema.safeParse(slug).success) return undefined;
  if ((RESERVED_SLUGS as readonly string[]).includes(slug)) return 'Link toko ini sudah dipakai. Pilih link lain.';
  if (slug.length < 3) return 'Link toko minimal 3 huruf.';
  if (slug.length > MAX) return `Link toko paling panjang ${MAX} huruf.`;
  return 'Link toko hanya boleh huruf kecil, angka, dan tanda hubung.';
}

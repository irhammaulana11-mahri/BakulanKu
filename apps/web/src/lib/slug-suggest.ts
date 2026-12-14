import { RESERVED_SLUGS, slugSchema, suggestSlug } from '@bakulanku/shared';

export { suggestSlug };

const MAX = 60;

/** Why the contract would refuse this link, in words for the admin. */
export function slugError(slug: string): string | undefined {
  if (slugSchema.safeParse(slug).success) return undefined;
  if ((RESERVED_SLUGS as readonly string[]).includes(slug)) return 'Link toko ini sudah dipakai. Pilih link lain.';
  if (slug.length < 3) return 'Link toko minimal 3 huruf.';
  if (slug.length > MAX) return `Link toko paling panjang ${MAX} huruf.`;
  return 'Link toko hanya boleh huruf kecil, angka, dan tanda hubung.';
}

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

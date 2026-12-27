import type { Permission } from '@bakulanku/shared';

/**
 * What a menu entry needs. Any one of the listed permissions is enough; an entry that is not listed is open to everyone.
 * This only hides entries that would lead to a "no access" screen: the API enforces the same permissions.
 */
const NEEDS: Record<string, readonly Permission[]> = {
  '/pedagang/pesanan': ['pesanan.lihat'],
  '/pedagang/kasir': ['kasir.transaksi'],
  '/pedagang/produk': ['produk.lihat'],
  // The Kas screen shows the books to one permission and the spending form to the other.
  '/pedagang/kas': ['kas.lihat_laporan', 'pengeluaran.catat'],
  '/pedagang/produk/harga': ['produk.lihat'],
  '/pedagang/pesanan/ambil': ['pesanan.proses'],
  '/pedagang/bon': ['bon.lihat'],
  '/pedagang/kulakan': ['kulakan.catat'],
  '/pedagang/opname': ['stok.opname'],
  '/pedagang/laporan-stok': ['stok.lihat'],
};

export function canSeeNavItem(href: string, permissions: readonly Permission[]): boolean {
  const needs = NEEDS[href];
  return !needs || needs.some((permission) => permissions.includes(permission));
}

export function visibleNavItems<T extends { href: string }>(items: readonly T[], permissions: readonly Permission[]): T[] {
  return items.filter((item) => canSeeNavItem(item.href, permissions));
}

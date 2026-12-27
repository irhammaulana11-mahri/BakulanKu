import { PERMISSIONS, type Permission } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { QUICK_LINKS, PRIMARY_ITEMS } from '@/components/merchant/merchant-sidebar';
import { canSeeNavItem, visibleNavItems } from '@/lib/merchant/nav-access';

const EMPLOYEE: Permission[] = ['pesanan.lihat', 'pesanan.proses', 'kasir.transaksi', 'produk.lihat', 'bon.lihat', 'stok.lihat', 'absensi.mandiri'];
const hrefs = (items: readonly { href: string }[]) => items.map((item) => item.href);

describe('merchant navigation by permission', () => {
  it('shows an owner every tab and every shortcut', () => {
    expect(hrefs(visibleNavItems(PRIMARY_ITEMS, [...PERMISSIONS]))).toEqual(hrefs(PRIMARY_ITEMS));
    expect(hrefs(visibleNavItems(QUICK_LINKS, [...PERMISSIONS]))).toEqual(hrefs(QUICK_LINKS));
  });

  it('hides Kas from an everyday employee, who cannot see the books or record spending', () => {
    expect(hrefs(visibleNavItems(PRIMARY_ITEMS, EMPLOYEE))).toEqual([
      '/pedagang/dashboard', '/pedagang/pesanan', '/pedagang/kasir', '/pedagang/produk', '/pedagang/profil', '/pedagang/lainnya',
    ]);
  });

  it('keeps Kas for an employee who may record spending, though not read the books', () => {
    expect(canSeeNavItem('/pedagang/kas', [...EMPLOYEE, 'pengeluaran.catat'])).toBe(true);
    expect(canSeeNavItem('/pedagang/kas', ['kas.lihat_laporan'])).toBe(true);
  });

  it('hides Kasir when the Kasir permission is withheld', () => {
    expect(canSeeNavItem('/pedagang/kasir', EMPLOYEE.filter((p) => p !== 'kasir.transaksi'))).toBe(false);
  });

  it('hides the shortcuts an employee cannot use', () => {
    expect(hrefs(visibleNavItems(QUICK_LINKS, EMPLOYEE))).toEqual([
      '/pedagang/produk/harga', '/pedagang/pesanan/ambil', '/pedagang/bon', '/pedagang/laporan-stok', '/pedagang/mulai',
    ]);
  });

  it('always keeps Dashboard, Profil Saya, Lainnya and the guide, even with no permission at all', () => {
    expect(hrefs(visibleNavItems([...PRIMARY_ITEMS, ...QUICK_LINKS], []))).toEqual([
      '/pedagang/dashboard', '/pedagang/profil', '/pedagang/lainnya', '/pedagang/mulai',
    ]);
  });

  it('judges a shortcut by its own permission, not by the tab it sits under', () => {
    expect(canSeeNavItem('/pedagang/produk/harga', ['produk.lihat'])).toBe(true);
    expect(canSeeNavItem('/pedagang/pesanan/ambil', ['pesanan.lihat'])).toBe(false);
  });
});

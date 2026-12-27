'use client';

import { BookOpen, Calculator, ClipboardCheck, ClipboardList, LayoutDashboard, Menu, Package, PackageSearch, ReceiptText, Scale, ShoppingBag, Truck, User, Wallet } from 'lucide-react';
import Link from 'next/link';
import type { Permission } from '@bakulanku/shared';
import { type NavItem } from '@/components/bottom-nav';
import { BrandLogo } from '@/components/brand-logo';
import { visibleNavItems } from '@/lib/merchant/nav-access';

export const PRIMARY_ITEMS: NavItem[] = [
  { href: '/pedagang/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/pedagang/pesanan', label: 'Pesanan', icon: ClipboardList },
  { href: '/pedagang/kasir', label: 'Kasir', icon: Calculator },
  { href: '/pedagang/produk', label: 'Produk', icon: Package },
  { href: '/pedagang/kas', label: 'Kas', icon: Wallet },
  { href: '/pedagang/profil', label: 'Profil Saya', icon: User },
  { href: '/pedagang/lainnya', label: 'Lainnya', icon: Menu },
];

export const QUICK_LINKS = [
  { href: '/pedagang/produk/harga', label: 'Harga hari ini', icon: Scale },
  { href: '/pedagang/pesanan/ambil', label: 'Ambil pesanan', icon: ShoppingBag },
  { href: '/pedagang/bon', label: 'Bon pelanggan', icon: ReceiptText },
  { href: '/pedagang/kulakan', label: 'Kulakan', icon: Truck },
  { href: '/pedagang/opname', label: 'Stok opname', icon: ClipboardCheck },
  { href: '/pedagang/laporan-stok', label: 'Laporan stok', icon: PackageSearch },
  { href: '/pedagang/mulai', label: 'Panduan mulai', icon: BookOpen },
] as const;


/** The espresso sidebar: brand, primary menu and quick links; shown on desktop and inside the mobile drawer. */
export function MerchantSidebar({ pathname, primaryItems, permissions, onNavigate }: {
  pathname: string;
  primaryItems: NavItem[];
  /** What the signed-in person may do; the shortcuts they cannot use are left out. Unknown yet: all of them show. */
  permissions?: readonly Permission[];
  onNavigate?: () => void;
}) {
  return (
  <div className="flex h-full flex-col gap-5 overflow-y-auto bg-sidebar p-4 text-sidebar-foreground">
    <div className="flex items-center justify-between gap-2 border-b border-sidebar-foreground/15 pb-4">
      <Link
        href="/pedagang/dashboard"
        onClick={onNavigate}
        className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <BrandLogo tone="dark" />
      </Link>
      <span className="rounded-full bg-sidebar-foreground/15 px-2.5 py-0.5 text-xs font-bold text-sidebar-foreground">
        Lapak
      </span>
    </div>

    <div className="space-y-1">
      <p className="px-3 pb-1 text-xs font-semibold text-sidebar-foreground/60">
        Menu Utama
      </p>
      <nav aria-label="Menu pedagang" className="flex flex-col gap-1">
        {primaryItems.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-12 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                active
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-sidebar-foreground/80 hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground'
              }`}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>

    <div className="space-y-1 border-t border-sidebar-foreground/15 pt-4">
      <p className="px-3 pb-1 text-xs font-semibold text-sidebar-foreground/60">
        Submenu &amp; Pintasan
      </p>
      <nav aria-label="Submenu pedagang" className="flex flex-col gap-1">
        {(permissions ? visibleNavItems(QUICK_LINKS, permissions) : QUICK_LINKS).map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-sidebar-foreground/15 text-sidebar-foreground'
                  : 'text-sidebar-foreground/75 hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground'
              }`}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  </div>
  );
}

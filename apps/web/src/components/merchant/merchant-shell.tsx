'use client';

import {
  BookOpen,
  ClipboardList,
  Menu,
  Package,
  Scale,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BottomNav, type NavItem } from '@/components/bottom-nav';
import { BrandLogo } from '@/components/brand-logo';

const PRIMARY_ITEMS: NavItem[] = [
  { href: '/pedagang/pesanan', label: 'Pesanan', icon: ClipboardList },
  { href: '/pedagang/produk', label: 'Produk', icon: Package },
  { href: '/pedagang/kas', label: 'Kas', icon: Wallet },
  { href: '/pedagang/lainnya', label: 'Lainnya', icon: Menu },
];

const QUICK_LINKS = [
  { href: '/pedagang/produk/harga', label: 'Harga hari ini', icon: Scale },
  { href: '/pedagang/mulai', label: 'Panduan mulai', icon: BookOpen },
] as const;

/**
 * Responsive merchant shell:
 * - Mobile & Tablet (< 1024px): keeps the 1-handed BottomNav at the bottom.
 * - Laptop & Desktop (1024px+): shows a dark espresso sidebar with BrandLogo and quick navigation.
 */
export function MerchantShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-5 lg:border-r lg:border-foreground/10 lg:bg-foreground lg:p-4 lg:text-background">
        <div className="flex items-center justify-between gap-2 border-b border-background/15 pb-4">
          <Link
            href="/pedagang/pesanan"
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <BrandLogo tone="dark" />
          </Link>
          <span className="rounded-full bg-background/15 px-2.5 py-0.5 text-xs font-bold text-background">
            Lapak
          </span>
        </div>

        <div className="space-y-1">
          <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-background/55">
            Menu Lapak
          </p>
          <nav aria-label="Menu pedagang" className="flex flex-col gap-1">
            {PRIMARY_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-12 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-background/80 hover:bg-background/10 hover:text-background'
                  }`}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto space-y-1 border-t border-background/15 pt-4">
          <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-background/55">
            Pintasan
          </p>
          {QUICK_LINKS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-12 items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-background/15 text-background'
                    : 'text-background/75 hover:bg-background/10 hover:text-background'
                }`}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </aside>

      {/* Main Content */}
      <div className="min-w-0 flex-1">{children}</div>

      {/* Mobile & Tablet BottomNav */}
      <div className="lg:hidden">
        <BottomNav items={PRIMARY_ITEMS} />
      </div>
    </div>
  );
}

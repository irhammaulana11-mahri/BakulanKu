'use client';

import {
  BookOpen,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackageSearch,
  ReceiptText,
  Scale,
  Settings,
  ShoppingBag,
  Store,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { BottomNav, type NavItem } from '@/components/bottom-nav';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import { api, isLoginRequired } from '@/lib/api';

const PRIMARY_ITEMS: NavItem[] = [
  { href: '/pedagang/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/pedagang/pesanan', label: 'Pesanan', icon: ClipboardList },
  { href: '/pedagang/kasir', label: 'Kasir', icon: Calculator },
  { href: '/pedagang/produk', label: 'Produk', icon: Package },
  { href: '/pedagang/kas', label: 'Kas', icon: Wallet },
  { href: '/pedagang/lainnya', label: 'Lainnya', icon: Menu },
];

const QUICK_LINKS = [
  { href: '/pedagang/produk/harga', label: 'Harga hari ini', icon: Scale },
  { href: '/pedagang/pesanan/ambil', label: 'Ambil pesanan', icon: ShoppingBag },
  { href: '/pedagang/bon', label: 'Bon pelanggan', icon: ReceiptText },
  { href: '/pedagang/kulakan', label: 'Kulakan', icon: Truck },
  { href: '/pedagang/opname', label: 'Stok opname', icon: ClipboardCheck },
  { href: '/pedagang/laporan-stok', label: 'Laporan stok', icon: PackageSearch },
  { href: '/pedagang/mulai', label: 'Panduan mulai', icon: BookOpen },
] as const;

/**
 * Full-width Volt-style responsive merchant shell:
 * - Mobile & Tablet (< 1024px): top header + drawer + 1-handed BottomNav.
 * - Laptop & Desktop (1024px+): dark espresso sidebar + sticky top bar + full-width workspace + footer.
 */
export function MerchantShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function handleLogout() {
    setLeaving(true);
    try {
      await api.request('logout');
    } catch (failure) {
      if (!isLoginRequired(failure)) {
        setLeaving(false);
        setConfirmLogout(false);
        return;
      }
    }
    try { window.localStorage.removeItem('bk_lapak'); } catch { /* nothing to clear */ }
    setConfirmLogout(false);
    setLeaving(false);
    router.push('/masuk?next=/pedagang/pesanan');
  }

  const sidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-5 overflow-y-auto bg-foreground p-4 text-background">
      <div className="flex items-center justify-between gap-2 border-b border-background/15 pb-4">
        <Link
          href="/pedagang/dashboard"
          onClick={onNavigate}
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
          Menu Utama
        </p>
        <nav aria-label="Menu pedagang" className="flex flex-col gap-1">
          {PRIMARY_ITEMS.map(({ href, label, icon: Icon }) => {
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

      <div className="space-y-1 border-t border-background/15 pt-4">
        <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-background/55">
          Submenu &amp; Pintasan
        </p>
        <nav aria-label="Submenu pedagang" className="flex flex-col gap-1">
          {QUICK_LINKS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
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
        </nav>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col bg-background lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh lg:shrink-0 lg:border-r lg:border-foreground/10">
        {sidebarContent()}
      </aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            aria-hidden
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-foreground/50 backdrop-blur-xs"
          />
          <aside className="relative z-50 flex h-full w-72 max-w-[85vw] flex-col shadow-xl">
            <button
              type="button"
              aria-label="Tutup menu"
              onClick={() => setDrawerOpen(false)}
              className="absolute top-3.5 right-3 z-10 flex size-10 cursor-pointer items-center justify-center rounded-lg text-background/80 hover:bg-background/10 hover:text-background"
            >
              <X aria-hidden className="size-5" />
            </button>
            {sidebarContent(() => setDrawerOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur-xs">
          <div className="flex w-full items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Buka menu lapak"
                onClick={() => setDrawerOpen(true)}
                className="text-foreground hover:bg-surface lg:hidden"
              >
                <Menu aria-hidden className="size-5" />
              </Button>
              <Link href="/pedagang/dashboard" className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring lg:hidden">
                <BrandLogo />
              </Link>
              <span className="hidden items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-muted-foreground lg:inline-flex">
                <Store aria-hidden className="size-3.5 text-primary-strong" />
                Portal Pedagang BakulanKu
              </span>
            </div>

            <div className="relative flex items-center gap-2">
              <Link
                href="/bantuan"
                className="inline-flex min-h-10 items-center rounded-xl px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface hover:text-foreground sm:text-sm"
              >
                Bantuan
              </Link>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-expanded={profileOpen}
                aria-label="Menu akun lapak"
                title="Akun Lapak"
                onClick={() => setProfileOpen((open) => !open)}
                className="size-11 rounded-xl p-0 hover:bg-surface"
              >
                <span
                  aria-hidden
                  className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground"
                >
                  <User className="size-4" />
                </span>
              </Button>

              {profileOpen && (
                <div
                  role="menu"
                  aria-label="Menu akun pedagang"
                  className="absolute top-full right-0 z-30 mt-2 w-[min(14rem,calc(100vw-2rem))] rounded-2xl border bg-card p-2 shadow-lg"
                >
                  <div className="mb-1 border-b px-3 py-2">
                    <p className="text-sm font-extrabold">Akun Pedagang</p>
                    <p className="text-xs text-muted-foreground">Kelola lapak BakulanKu</p>
                  </div>
                  <Link
                    role="menuitem"
                    href="/pedagang/dashboard"
                    onClick={() => setProfileOpen(false)}
                    className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                  >
                    <LayoutDashboard aria-hidden className="size-4 text-primary-strong" />
                    Dashboard
                  </Link>
                  <Link
                    role="menuitem"
                    href="/pedagang/lainnya"
                    onClick={() => setProfileOpen(false)}
                    className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                  >
                    <Settings aria-hidden className="size-4 text-primary-strong" />
                    Pengaturan Lapak
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      setConfirmLogout(true);
                    }}
                    className="mt-1 flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border-t px-3 py-2 text-left text-sm font-bold text-destructive hover:bg-primary-soft/40"
                  >
                    <LogOut aria-hidden className="size-4" />
                    Keluar
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="w-full flex-1 px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
          <div className="mx-auto w-full max-w-[1600px] rounded-2xl border border-border/80 bg-surface/65 p-4 shadow-xs sm:p-6">
            {children}
          </div>
        </div>

        <footer className="hidden border-t bg-card px-4 py-4 text-xs text-muted-foreground sm:px-6 lg:block lg:px-8">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2">
            <p>© {new Date().getFullYear()} BakulanKu · Portal Pedagang</p>
            <nav aria-label="Tautan cepat pedagang" className="flex items-center gap-4">
              <Link href="/pedagang/dashboard" className="hover:text-foreground hover:underline">Dashboard</Link>
              <Link href="/pedagang/pesanan" className="hover:text-foreground hover:underline">Pesanan</Link>
              <Link href="/pedagang/produk" className="hover:text-foreground hover:underline">Produk</Link>
              <Link href="/pedagang/kas" className="hover:text-foreground hover:underline">Kas</Link>
              <Link href="/bantuan" className="hover:text-foreground hover:underline">Bantuan</Link>
            </nav>
          </div>
        </footer>
      </div>

      {/* Mobile & Tablet BottomNav */}
      <div className="lg:hidden">
        <BottomNav items={PRIMARY_ITEMS} />
      </div>

      <ConfirmDialog
        open={confirmLogout}
        title="Keluar dari akun lapak?"
        description="Anda perlu masuk kembali menggunakan kode WhatsApp untuk mengelola pesanan dan kas lapak."
        confirmLabel="Ya, keluar"
        cancelLabel="Batal"
        tone="destructive"
        loading={leaving}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}

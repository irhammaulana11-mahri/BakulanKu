'use client';

import {
  Bell,
  BookOpen,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackageSearch,
  ReceiptText,
  Scale,
  Settings,
  ShoppingBag,
  Smartphone,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { BottomNav, type NavItem } from '@/components/bottom-nav';
import { BrandLogo } from '@/components/brand-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { api, isLoginRequired, type ResponseOf } from '@/lib/api';
import { forgetSignedIn } from '@/lib/signed-in';
import { isServiceStore } from '@/lib/terms';
import { MerchantSessionContext } from './merchant-store';

const PRIMARY_ITEMS: NavItem[] = [
  { href: '/pedagang/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/pedagang/pesanan', label: 'Pesanan', icon: ClipboardList },
  { href: '/pedagang/kasir', label: 'Kasir', icon: Calculator },
  { href: '/pedagang/produk', label: 'Produk', icon: Package },
  { href: '/pedagang/kas', label: 'Kas', icon: Wallet },
  { href: '/pedagang/profil', label: 'Profil Saya', icon: User },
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
export function MerchantShell({
  children,
  initialSessionMissing = false,
}: {
  children: ReactNode;
  initialSessionMissing?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'notif' | 'profile' | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [me, setMe] = useState<ResponseOf<'getMe'>>();
  const [meFailed, setMeFailed] = useState(initialSessionMissing);
  const [newOrdersCount, setNewOrdersCount] = useState(0);
  const [goodsCategory, setGoodsCategory] = useState<string>();
  // A laundry sells services, so its list of goods is called "Layanan".
  const primaryItems = PRIMARY_ITEMS.map((item) => (item.href === '/pedagang/produk' && isServiceStore(goodsCategory) ? { ...item, label: 'Layanan' } : item));
  const menusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialSessionMissing) {
      setMeFailed(true);
      return;
    }
    let active = true;
    api.request('getMe').then((data) => {
      if (!active) return;
      setMe(data);
      setMeFailed(false);
      let chosenId: string | null = null;
      try { chosenId = window.localStorage.getItem('bk_lapak'); } catch { /* ignore */ }
      const activeStore = data.stores.find((s) => s.storeId === chosenId) ?? data.stores[0];
      setGoodsCategory(activeStore?.goodsCategory);
      if (activeStore && activeStore.permissions.includes('pesanan.lihat')) {
        api.request('listMerchantOrders', {
          params: { storeId: activeStore.storeId },
          query: { status: 'baru', limit: 20 },
        }).then((res) => {
          if (active) setNewOrdersCount(res.items.length);
        }).catch(() => {});
      }
    }).catch(() => {
      if (active) setMeFailed(true);
    });
    return () => { active = false; };
  }, [pathname, initialSessionMissing]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointer = (event: MouseEvent) => {
      if (!menusRef.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const currentTitle = pathname.startsWith('/pedagang/profil')
    ? 'Profil Saya'
    : [...primaryItems, ...QUICK_LINKS].find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.label ?? 'Portal Pedagang';

  let activeStoreId: string | null = null;
  try { activeStoreId = typeof window !== 'undefined' ? window.localStorage.getItem('bk_lapak') : null; } catch { /* ignore */ }
  const activeStore = me?.stores.find((s) => s.storeId === activeStoreId) ?? me?.stores[0];
  const userName = me?.user.name ?? 'Akun Pedagang';
  const userInitial = userName.trim().charAt(0).toUpperCase() || 'P';
  const roleLabel = activeStore?.role === 'pemilik' ? 'Pemilik' : activeStore?.role === 'karyawan' ? 'Karyawan' : 'Pedagang';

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
    forgetSignedIn();
    setConfirmLogout(false);
    setLeaving(false);
    router.push('/masuk?next=/pedagang/pesanan');
  }

  const sidebarContent = (onNavigate?: () => void) => (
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

  const showChrome = !meFailed;

  return (
    <div className={showChrome ? 'flex min-h-dvh flex-col bg-background lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]' : 'flex min-h-dvh flex-col bg-background'}>
      {/* Desktop Sidebar */}
      {showChrome && (
        <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh lg:shrink-0 lg:border-r lg:border-foreground/10">
          {sidebarContent()}
        </aside>
      )}

      {/* Mobile / Tablet Slide-over Drawer */}
      {showChrome && drawerOpen && (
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
              className="absolute top-3.5 right-3 z-10 flex size-10 cursor-pointer items-center justify-center rounded-lg text-sidebar-foreground/80 hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground"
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
          <div className="flex w-full items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              {showChrome ? (
                <>
                  <button
                    type="button"
                    aria-label="Buka menu lapak"
                    onClick={() => setDrawerOpen(true)}
                    className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-card text-foreground hover:bg-surface lg:hidden"
                  >
                    <Menu aria-hidden className="size-5" />
                  </button>
                  <div className="flex min-w-0 flex-1 items-center gap-2 text-xs sm:text-sm">
                    <span className="hidden shrink-0 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-strong sm:inline-flex">
                      {roleLabel}
                    </span>
                    <span aria-hidden className="hidden shrink-0 text-muted-foreground sm:inline">/</span>
                    <span className="line-clamp-2 font-bold leading-tight text-foreground sm:truncate">{currentTitle}</span>
                  </div>
                </>
              ) : (
                <Link href="/" className="inline-flex min-h-10 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
                  <BrandLogo />
                </Link>
              )}
            </div>

            <div ref={menusRef} className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
              <ThemeToggle />

              {/* Notification Bell */}
              {showChrome && (
                <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'notif' ? null : 'notif'))}
                  aria-expanded={openMenu === 'notif'}
                  aria-label={`${newOrdersCount} notifikasi pesanan baru`}
                  title="Notifikasi"
                  className="relative flex size-12 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Bell aria-hidden className="size-4 text-foreground" />
                  {newOrdersCount > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 py-0.5 text-[10px] leading-none font-extrabold tabular-nums text-primary-foreground">
                      {newOrdersCount > 99 ? '99+' : newOrdersCount}
                    </span>
                  )}
                </button>

                {openMenu === 'notif' && (
                  <div
                    role="region"
                    aria-label="Notifikasi pedagang"
                    className="absolute right-0 z-30 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-2xl border bg-popover p-4 text-popover-foreground shadow-md"
                  >
                    <div className="mb-2 flex items-center justify-between border-b pb-2">
                      <p className="text-sm font-extrabold">Notifikasi</p>
                      <button
                        type="button"
                        onClick={() => setOpenMenu(null)}
                        className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                      >
                        Tutup
                      </button>
                    </div>
                    <ul className="space-y-2 text-sm">
                      <li>
                        <Link
                          href="/pedagang/pesanan"
                          onClick={() => setOpenMenu(null)}
                          className="flex min-h-11 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                        >
                          <span className="font-medium">Pesanan baru</span>
                          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-extrabold tabular-nums text-primary-strong">
                            {newOrdersCount}
                          </span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/bantuan"
                          onClick={() => setOpenMenu(null)}
                          className="flex min-h-11 items-center gap-2 rounded-xl bg-surface px-3 py-2 font-medium transition-colors hover:bg-primary-soft/50"
                        >
                          <HelpCircle aria-hidden className="size-4 text-primary-strong" />
                          <span>Pusat Bantuan</span>
                        </Link>
                      </li>
                    </ul>
                  </div>
                )}
                </div>
              )}

              {/* User Avatar & Profile Dropdown */}
              {showChrome && (
                <div className="relative">
                <button
                  type="button"
                  aria-expanded={openMenu === 'profile'}
                  aria-label="Menu akun lapak"
                  title="Akun Lapak"
                  onClick={() => setOpenMenu((m) => (m === 'profile' ? null : 'profile'))}
                  className="flex size-12 cursor-pointer items-center justify-center rounded-full bg-primary text-sm font-extrabold text-primary-foreground shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {userInitial}
                </button>

                {openMenu === 'profile' && (
                  <div
                    role="menu"
                    aria-label="Menu akun pedagang"
                    className="absolute top-full right-0 z-30 mt-2 w-64 rounded-2xl border bg-popover p-2 text-popover-foreground shadow-md"
                  >
                    <div className="mb-1 border-b px-3 py-2.5">
                      <p className="truncate text-sm font-extrabold">{userName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {me?.user.phone ?? activeStore?.name ?? 'Kelola lapak BakulanKu'}
                      </p>
                      <span className="mt-1.5 inline-flex rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-strong">
                        {roleLabel}
                      </span>
                    </div>
                    <Link
                      role="menuitem"
                      href="/pedagang/profil"
                      onClick={() => setOpenMenu(null)}
                      className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                    >
                      <User aria-hidden className="size-4 text-primary-strong" />
                      Profil Saya
                    </Link>
                    <Link
                      role="menuitem"
                      href="/pedagang/lainnya"
                      onClick={() => setOpenMenu(null)}
                      className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                    >
                      <Settings aria-hidden className="size-4 text-primary-strong" />
                      Pengaturan Lapak
                    </Link>
                    <Link
                      role="menuitem"
                      href="/aplikasi"
                      onClick={() => setOpenMenu(null)}
                      className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                    >
                      <Smartphone aria-hidden className="size-4 text-primary-strong" />
                      Unduh Aplikasi
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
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
              )}
            </div>
          </div>
        </header>

        <div className="w-full flex-1 px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
          <div className="mx-auto w-full max-w-[1600px] rounded-2xl border border-border/80 bg-surface/65 p-4 shadow-xs sm:p-6">
            <MerchantSessionContext.Provider value={initialSessionMissing}>
              {children}
            </MerchantSessionContext.Provider>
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
      {showChrome && (
        <div className="lg:hidden">
          <BottomNav items={primaryItems} />
        </div>
      )}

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

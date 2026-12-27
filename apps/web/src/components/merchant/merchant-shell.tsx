'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { BottomNav } from '@/components/bottom-nav';
import { BrandLogo } from '@/components/brand-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { api, isLoginRequired, type ResponseOf } from '@/lib/api';
import { forgetSignedIn } from '@/lib/signed-in';
import { visibleNavItems } from '@/lib/merchant/nav-access';
import { isServiceStore } from '@/lib/terms';
import { MerchantSessionContext } from './merchant-store';
import { MerchantSidebar, PRIMARY_ITEMS, QUICK_LINKS } from './merchant-sidebar';
import { MerchantNotificationMenu } from './merchant-notification-menu';
import { MerchantProfileMenu } from './merchant-profile-menu';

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
  // Until /me is back everything shows (the owner is the common case); then entries this person cannot use go away.
  const permissions = activeStore?.permissions;
  const menuItems = permissions ? visibleNavItems(primaryItems, permissions) : primaryItems;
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
    <MerchantSidebar pathname={pathname} primaryItems={menuItems} permissions={permissions} onNavigate={onNavigate} />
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
                <MerchantNotificationMenu
                  count={newOrdersCount}
                  open={openMenu === 'notif'}
                  onToggle={() => setOpenMenu((m) => (m === 'notif' ? null : 'notif'))}
                  onClose={() => setOpenMenu(null)}
                />
              )}

              {/* User Avatar & Profile Dropdown */}
              {showChrome && (
                <MerchantProfileMenu
                  userName={userName}
                  userInitial={userInitial}
                  userContact={me?.user.phone ?? activeStore?.name ?? 'Kelola lapak BakulanKu'}
                  roleLabel={roleLabel}
                  open={openMenu === 'profile'}
                  onToggle={() => setOpenMenu((m) => (m === 'profile' ? null : 'profile'))}
                  onClose={() => setOpenMenu(null)}
                  onRequestLogout={() => setConfirmLogout(true)}
                />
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
          <BottomNav items={menuItems} />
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

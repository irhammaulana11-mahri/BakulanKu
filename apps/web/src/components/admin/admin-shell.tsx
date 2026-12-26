'use client';

import { LayoutGrid, LogOut, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import { FormError } from '@/components/form-error';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from './confirm-dialog';
import { useWide } from './use-wide';
import { AdminHeaderContext } from './admin-header-context';
import type { AdminHeaderRefresh, AdminSection, AdminNotifications } from './admin-shell-types';
import { AdminNav, SECTION_ICONS } from './admin-nav';
import { AdminNotificationMenu } from './admin-notification-menu';
import { AdminProfileMenu } from './admin-profile-menu';
import { AdminPageHeader } from './admin-page-header';

export { useAdminRefresh } from './admin-header-context';
export type { AdminHeaderAction, AdminHeaderRefresh, AdminSection, AdminNotifications } from './admin-shell-types';

interface Props {
  sections: Record<string, AdminSection>;
  current: string;
  title: string;
  breadcrumbDetail?: string;
  /** The menu belongs to a signed-in admin who has passed the authenticator code. */
  showMenu: boolean;
  /** Hide the page header card on full-page error states. */
  showPageHeader?: boolean;
  /** "Keluar" is offered while signed in as an admin, also before the code is entered. */
  canLogout: boolean;
  leaving: boolean;
  logoutError?: string;
  onLogout: () => void;
  notifications?: AdminNotifications;
  children: ReactNode;
}

/**
 * Full-width Volt-style responsive admin shell:
 * - Desktop (1024px+): dark espresso sidebar + sticky top bar (notification & profile dropdowns) + breadcrumb + fluid workspace + footer.
 * - Mobile & Tablet (<1024px): sticky top bar with slide-over navigation drawer, notification & profile dropdowns, and full-width content.
 */
export function AdminShell({
  sections,
  current,
  title,
  breadcrumbDetail,
  showMenu,
  showPageHeader = true,
  canLogout,
  leaving,
  logoutError,
  onLogout,
  notifications,
  children,
}: Props) {
  const wide = useWide();
  const sidebar = wide && showMenu;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'notif' | 'profile' | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [refreshSlot, setRefreshSlot] = useState<AdminHeaderRefresh | null>(null);
  const refreshRef = useRef<(() => void) | null>(null);
  const actionRef = useRef<(() => void) | null>(null);

  const totalAlerts =
    (notifications?.waitingRegistrations ?? 0) +
    (notifications?.waitingPlanRequests ?? 0) +
    (notifications?.trialsEndingSoon ?? 0) +
    (notifications?.refusedToday ?? 0);

  const currentSection = sections[current];
  const PageIcon = SECTION_ICONS[current] ?? LayoutGrid;
  const headingTitle = currentSection?.title ?? title;
  const headingDescription = currentSection?.description;

  const [systemOpen, setSystemOpen] = useState(false);

  const sidebarContent = (onNavigate?: () => void) => (
    <AdminNav
      sections={sections}
      current={current}
      notifications={notifications}
      systemOpen={systemOpen}
      onToggleSystem={() => setSystemOpen((now) => !now)}
      onNavigate={onNavigate}
    />
  );

  return (
    <div className={sidebar ? 'grid min-h-dvh grid-cols-[16.5rem_minmax(0,1fr)] bg-background' : 'flex min-h-dvh flex-col bg-background'}>
      {sidebar && (
        <aside aria-label="Navigasi samping admin" className="sticky top-0 h-dvh shrink-0 overflow-y-auto border-r border-foreground/10">
          {sidebarContent()}
        </aside>
      )}

      {/* Mobile & Tablet Slide-Over Drawer */}
      {showMenu && drawerOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            aria-hidden
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-foreground/50 backdrop-blur-xs"
          />
          <aside
            aria-label="Menu navigasi admin"
            className="relative z-50 flex h-full w-72 max-w-[85vw] flex-col bg-sidebar shadow-2xl"
          >
            <div className="flex items-center justify-end p-2 pb-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tutup menu"
                onClick={() => setDrawerOpen(false)}
                className="text-sidebar-foreground/80 hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground"
              >
                <X aria-hidden className="size-5" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {sidebarContent(() => setDrawerOpen(false))}
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur-xs">
          <div className="flex w-full items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              {showMenu && !sidebar && (
                <button
                  type="button"
                  aria-label="Buka menu admin"
                  onClick={() => setDrawerOpen(true)}
                  className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-card text-foreground hover:bg-surface lg:hidden"
                >
                  <Menu aria-hidden className="size-5" />
                </button>
              )}
              {!showMenu && (
                <Link href="/admin/ringkasan" className="inline-flex min-h-12 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
                  <BrandLogo />
                </Link>
              )}
              {showMenu && (
                <div className="flex min-w-0 flex-1 items-center gap-2 text-xs sm:text-sm">
                  <span className="hidden shrink-0 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-strong sm:inline-flex">
                    Admin
                  </span>
                  <span aria-hidden className="hidden text-muted-foreground sm:inline">/</span>
                  {breadcrumbDetail && currentSection ? (
                    <>
                      <Link
                        href={currentSection.href}
                        className="hidden min-h-12 min-w-12 max-w-full items-center rounded-lg px-1 font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:inline-flex"
                      >
                        <span className="truncate">{headingTitle}</span>
                      </Link>
                      <span aria-hidden className="hidden text-muted-foreground sm:inline">/</span>
                      <span className="font-bold leading-tight text-foreground sm:truncate">{breadcrumbDetail}</span>
                    </>
                  ) : (
                    <span className="font-bold leading-tight text-foreground sm:truncate">{headingTitle}</span>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <ThemeToggle />

              {/* Notification Bell Dropdown */}
              {showMenu && notifications && (
                <AdminNotificationMenu
                  notifications={notifications}
                  totalAlerts={totalAlerts}
                  open={openMenu === 'notif'}
                  onToggle={() => setOpenMenu((m) => (m === 'notif' ? null : 'notif'))}
                  onClose={() => setOpenMenu(null)}
                />
              )}

              {/* Profile Dropdown */}
              {showMenu && (
                <AdminProfileMenu
                  canLogout={canLogout}
                  open={openMenu === 'profile'}
                  onToggle={() => setOpenMenu((m) => (m === 'profile' ? null : 'profile'))}
                  onClose={() => setOpenMenu(null)}
                  onRequestLogout={() => setConfirmLogout(true)}
                />
              )}

              {!showMenu && canLogout && (
                <Button type="button" variant="ghost" onClick={() => setConfirmLogout(true)} loading={leaving} className="gap-1.5">
                  <LogOut aria-hidden className="size-4" />
                  <span>Keluar</span>
                </Button>
              )}
            </div>
          </div>
        </header>

        {/* Fluid Main Content */}
        <main className="w-full flex-1 px-2.5 py-3 sm:px-6 sm:py-4 lg:px-8 lg:py-6">
          <div className="mx-auto w-full max-w-[1600px] space-y-4 rounded-2xl border border-border/80 bg-surface/65 p-2.5 shadow-xs sm:p-6">
            {/* The gate and code screens have no page header, but the page still needs its one level-1 heading. */}
            {!showPageHeader && <h1 className="sr-only">{headingTitle}</h1>}
            {/* Unified Card Page Header */}
            {showPageHeader && (
              <AdminPageHeader
                headingTitle={headingTitle}
                headingDescription={headingDescription}
                PageIcon={PageIcon}
                backHref={breadcrumbDetail && currentSection ? currentSection.href : undefined}
                refreshSlot={refreshSlot}
                onRefresh={() => refreshRef.current?.()}
                onAction={() => actionRef.current?.()}
              />
            )}

            <AdminHeaderContext.Provider value={{ setRefresh: setRefreshSlot, refreshRef, actionRef }}>
              {children}
            </AdminHeaderContext.Provider>
            {!sidebar && logoutError && <div className="mt-4"><FormError message={logoutError} /></div>}
          </div>
        </main>

        {/* Admin Footer (Desktop only, matching MerchantShell) */}
        <footer className="hidden border-t bg-card px-4 py-4 text-xs text-muted-foreground sm:px-6 lg:block lg:px-8">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2">
            <p>© {new Date().getFullYear()} BakulanKu · Panel Pengelola Platform</p>
            {showMenu && (
              <nav aria-label="Tautan cepat admin" className="flex items-center gap-4">
                <Link href="/admin" className="inline-flex min-h-12 min-w-12 items-center justify-center px-1 hover:text-foreground hover:underline">Dashboard</Link>
                <Link href="/admin/verifikasi" className="inline-flex min-h-12 min-w-12 items-center justify-center px-1 hover:text-foreground hover:underline">Verifikasi</Link>
                <Link href="/admin/toko" className="inline-flex min-h-12 min-w-12 items-center justify-center px-1 hover:text-foreground hover:underline">Toko</Link>
                <Link href="/admin/audit" className="inline-flex min-h-12 min-w-12 items-center justify-center px-1 hover:text-foreground hover:underline">Audit</Link>
              </nav>
            )}
          </div>
        </footer>
      </div>

      {/* Custom Logout Confirmation Alert */}
      <ConfirmDialog
        open={confirmLogout}
        title="Keluar dari panel admin?"
        description="Sesi admin Anda akan diakhiri dan Anda perlu masuk ulang untuk mengakses halaman ini."
        confirmLabel="Ya, keluar"
        cancelLabel="Batal"
        tone="destructive"
        loading={leaving}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          onLogout();
        }}
      />
    </div>
  );
}

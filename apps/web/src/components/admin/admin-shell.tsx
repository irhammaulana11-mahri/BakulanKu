'use client';

import {
  Bell,
  ChevronRight,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MessageCircle,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Store,
  User,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from './confirm-dialog';
import { useWide } from './use-wide';

export interface AdminSection {
  href: string;
  menu: string;
  title?: string;
  description?: string;
}

export interface AdminNotifications {
  waitingRegistrations: number;
  trialsEndingSoon: number;
  refusedToday: number;
}

interface Props {
  sections: Record<string, AdminSection>;
  current: string;
  title: string;
  breadcrumbDetail?: string;
  /** The menu belongs to a signed-in admin who has passed the authenticator code. */
  showMenu: boolean;
  /** "Keluar" is offered while signed in as an admin, also before the code is entered. */
  canLogout: boolean;
  leaving: boolean;
  logoutError?: string;
  onLogout: () => void;
  notifications?: AdminNotifications;
  children: ReactNode;
}

const SECTION_ICONS: Record<string, LucideIcon> = {
  summary: LayoutDashboard,
  registrations: UserCheck,
  stores: Store,
  users: Users,
  audit: ShieldAlert,
  whatsapp: MessageCircle,
  settings: Settings,
};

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
  canLogout,
  leaving,
  logoutError,
  onLogout,
  notifications,
  children,
}: Props) {
  const wide = useWide();
  const sidebar = wide && showMenu;
  const [openMenu, setOpenMenu] = useState<'notif' | 'profile' | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const totalAlerts =
    (notifications?.waitingRegistrations ?? 0) +
    (notifications?.trialsEndingSoon ?? 0) +
    (notifications?.refusedToday ?? 0);

  const currentSection = sections[current];
  const PageIcon = SECTION_ICONS[current] ?? LayoutGrid;
  const headingTitle = currentSection?.title ?? title;
  const headingDescription = currentSection?.description;

  const renderNavLinks = (onNavigate?: () => void) =>
    Object.entries(sections).map(([key, { href, menu }]) => {
      const Icon = SECTION_ICONS[key] ?? LayoutGrid;
      const badgeCount = key === 'registrations' ? (notifications?.waitingRegistrations ?? 0) : 0;
      const active = key === current;
      return (
        <Link
          key={key}
          href={href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          className={`flex min-h-12 items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
            active
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-background/80 hover:bg-background/10 hover:text-background'
          }`}
        >
          <span className="inline-flex items-center gap-3 truncate">
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{menu}</span>
          </span>
          {badgeCount > 0 && (
            <span
              className={`inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-extrabold tabular-nums ${
                active ? 'bg-primary-foreground text-primary-strong' : 'bg-primary text-primary-foreground'
              }`}
            >
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </Link>
      );
    });

  const sidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-5 bg-foreground p-4 text-background">
      <div className="flex items-center justify-between gap-2 border-b border-background/15 pb-4">
        <Link
          href="/admin/ringkasan"
          onClick={onNavigate}
          className="inline-flex min-h-12 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <BrandLogo tone="dark" />
        </Link>
        <span className="rounded-full bg-background/15 px-2.5 py-0.5 text-xs font-bold text-background">
          Admin
        </span>
      </div>

      <div className="space-y-1">
        <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-background/55">
          Navigasi Utama
        </p>
        <nav aria-label="Menu admin" className="flex flex-col gap-1">
          {renderNavLinks(onNavigate)}
        </nav>
      </div>
    </div>
  );

  return (
    <div className={sidebar ? 'grid min-h-dvh grid-cols-[16.5rem_minmax(0,1fr)] bg-background' : 'flex min-h-dvh flex-col bg-background'}>
      {sidebar && (
        <aside aria-label="Navigasi samping admin" className="sticky top-0 h-dvh shrink-0 overflow-y-auto border-r border-foreground/10">
          {sidebarContent()}
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur-xs">
          <div className="flex w-full items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              {!sidebar && (
                <Link href="/admin/ringkasan" className="inline-flex min-h-12 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
                  <BrandLogo />
                </Link>
              )}
              {sidebar && (
                <span className="hidden items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-muted-foreground sm:inline-flex">
                  <ShieldCheck aria-hidden className="size-3.5 text-success-strong" />
                  Panel Admin BakulanKu · Zona waktu WIB
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {/* Notification Bell Dropdown */}
              {showMenu && notifications && (
                <div className="relative">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setOpenMenu((m) => (m === 'notif' ? null : 'notif'))}
                    aria-expanded={openMenu === 'notif'}
                    aria-label={`${totalAlerts > 99 ? '99+' : totalAlerts} notifikasi admin`}
                    title="Notifikasi"
                    className="relative size-12 rounded-xl text-foreground hover:bg-surface"
                  >
                    <Bell aria-hidden className="size-5 text-primary-strong" />
                    {totalAlerts > 0 && (
                      <span className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 py-0.5 text-[10px] leading-none font-extrabold tabular-nums text-primary-foreground">
                        {totalAlerts > 99 ? '99+' : totalAlerts}
                      </span>
                    )}
                  </Button>

                  {openMenu === 'notif' && (
                    <div
                      role="region"
                      aria-label="Daftar notifikasi admin"
                      className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border bg-card p-4 shadow-lg sm:w-80"
                    >
                      <div className="mb-2 flex items-center justify-between border-b pb-2">
                        <p className="text-sm font-extrabold">Pusat Notifikasi</p>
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
                            href="/admin/verifikasi"
                            onClick={() => setOpenMenu(null)}
                            className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                          >
                            <span className="font-medium">Pendaftaran menunggu</span>
                            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-extrabold tabular-nums text-primary-strong">
                              {notifications.waitingRegistrations}
                            </span>
                          </Link>
                        </li>
                        <li>
                          <Link
                            href="/admin/toko"
                            onClick={() => setOpenMenu(null)}
                            className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                          >
                            <span className="font-medium">Masa coba berakhir (7 hari)</span>
                            <span className="rounded-full bg-chip px-2 py-0.5 text-xs font-extrabold tabular-nums text-foreground">
                              {notifications.trialsEndingSoon}
                            </span>
                          </Link>
                        </li>
                        <li>
                          <Link
                            href="/admin/audit"
                            onClick={() => setOpenMenu(null)}
                            className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                          >
                            <span className="font-medium">Percobaan ditolak hari ini</span>
                            <span className="rounded-full bg-chip px-2 py-0.5 text-xs font-extrabold tabular-nums text-foreground">
                              {notifications.refusedToday}
                            </span>
                          </Link>
                        </li>
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Profile Dropdown */}
              {showMenu && (
                <div className="relative">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setOpenMenu((m) => (m === 'profile' ? null : 'profile'))}
                    aria-expanded={openMenu === 'profile'}
                    aria-label="Menu profil admin"
                    title="Profil Admin"
                    className="size-12 rounded-xl p-0 hover:bg-surface"
                  >
                    <User aria-hidden className="size-5" />
                  </Button>

                  {openMenu === 'profile' && (
                    <div
                      role="menu"
                      aria-label="Menu akun admin"
                      className="absolute right-0 z-30 mt-2 w-60 rounded-2xl border bg-card p-2 shadow-lg"
                    >
                      <div className="mb-1 border-b px-3 py-2">
                        <p className="text-sm font-extrabold">Admin Platform</p>
                        <p className="text-xs text-muted-foreground">BakulanKu Management</p>
                      </div>
                      <Link
                        role="menuitem"
                        href="/admin"
                        onClick={() => setOpenMenu(null)}
                        className="flex min-h-12 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                      >
                        <LayoutDashboard aria-hidden className="size-4 text-primary-strong" />
                        Dashboard
                      </Link>
                      <Link
                        role="menuitem"
                        href="/admin/verifikasi"
                        onClick={() => setOpenMenu(null)}
                        className="flex min-h-12 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                      >
                        <UserCheck aria-hidden className="size-4 text-primary-strong" />
                        Verifikasi Pedagang
                      </Link>
                      <Link
                        role="menuitem"
                        href="/admin/pengaturan"
                        onClick={() => setOpenMenu(null)}
                        className="flex min-h-12 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                      >
                        <Settings aria-hidden className="size-4 text-primary-strong" />
                        Pengaturan
                      </Link>
                      <Link
                        role="menuitem"
                        href="/admin/audit"
                        onClick={() => setOpenMenu(null)}
                        className="flex min-h-12 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                      >
                        <ShieldAlert aria-hidden className="size-4 text-primary-strong" />
                        Catatan Audit
                      </Link>
                      {canLogout && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            setConfirmLogout(true);
                          }}
                          className="mt-1 flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-xl border-t px-3 py-2 text-left text-sm font-bold text-destructive hover:bg-primary-soft/40"
                        >
                          <LogOut aria-hidden className="size-4" />
                          Keluar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {!showMenu && canLogout && (
                <Button type="button" variant="ghost" onClick={() => setConfirmLogout(true)} loading={leaving} className="gap-1.5">
                  <LogOut aria-hidden className="size-4" />
                  <span>Keluar</span>
                </Button>
              )}
            </div>
          </div>
          {showMenu && !sidebar && (
            <nav aria-label="Menu admin" className="flex flex-wrap gap-1.5 border-t px-4 py-2 sm:px-6">
              {Object.entries(sections).map(([key, { href, menu }]) => {
                const active = key === current;
                return (
                  <Link
                    key={key}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex min-h-12 items-center rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'bg-surface text-foreground hover:bg-primary-soft/60'
                    }`}
                  >
                    {menu}
                  </Link>
                );
              })}
            </nav>
          )}
        </header>

        {/* Fluid Main Content */}
        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1600px] space-y-6">
            {/* Breadcrumb & Page Title Header */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2">
                {showMenu && (
                  <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <Link href="/admin/ringkasan" className="inline-flex min-h-12 items-center gap-1 hover:text-foreground">
                      <Home aria-hidden className="size-3.5" />
                      <span>Admin</span>
                    </Link>
                    <ChevronRight aria-hidden className="size-3.5" />
                    {breadcrumbDetail && currentSection ? (
                      <>
                        <Link href={currentSection.href} className="inline-flex min-h-12 items-center hover:text-foreground">
                          {headingTitle}
                        </Link>
                        <ChevronRight aria-hidden className="size-3.5" />
                        <span className="text-foreground">{breadcrumbDetail}</span>
                      </>
                    ) : (
                      <span className="text-foreground">{headingTitle}</span>
                    )}
                  </nav>
                )}
                <div className="flex items-start gap-3.5">
                  <span className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                    <PageIcon aria-hidden className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">{headingTitle}</h1>
                    {headingDescription && (
                      <p className="mt-0.5 text-sm text-muted-foreground">{headingDescription}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Consistent Outer Page Wrapper */}
            <div className="rounded-2xl border border-border/80 bg-surface/65 p-4 shadow-xs sm:p-6">
              {children}
            </div>
            {!sidebar && logoutError && <div className="mt-4"><FormError message={logoutError} /></div>}
          </div>
        </main>

        {/* Admin Footer */}
        <footer className="border-t bg-card px-4 py-4 text-xs text-muted-foreground sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} BakulanKu · Panel Pengelola Platform</p>
            {showMenu && (
              <nav aria-label="Tautan cepat admin" className="flex flex-wrap items-center gap-2">
                <Link href="/admin" className="inline-flex min-h-12 min-w-12 items-center justify-center px-2 hover:text-foreground hover:underline">Dashboard</Link>
                <Link href="/admin/verifikasi" className="inline-flex min-h-12 min-w-12 items-center justify-center px-2 hover:text-foreground hover:underline">Verifikasi</Link>
                <Link href="/admin/toko" className="inline-flex min-h-12 min-w-12 items-center justify-center px-2 hover:text-foreground hover:underline">Toko</Link>
                <Link href="/admin/audit" className="inline-flex min-h-12 min-w-12 items-center justify-center px-2 hover:text-foreground hover:underline">Audit</Link>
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

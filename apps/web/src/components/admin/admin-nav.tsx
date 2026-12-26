'use client';

import { ChevronRight, DatabaseBackup, LayoutDashboard, LayoutGrid, MessageCircle, Settings, ShieldAlert, Store, User, UserCheck, Users, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import type { AdminSection, AdminNotifications } from './admin-shell-types';

/** How the menu is grouped. A key that is not listed is still shown, after the groups. "Sistem" stays folded until it is needed. */
const NAV_GROUPS: { label: string | null; keys: string[]; collapsible?: boolean }[] = [
  { label: null, keys: ['summary'] },
  { label: 'Persetujuan', keys: ['registrations', 'planRequests'] },
  { label: 'Data', keys: ['stores', 'users'] },
  { label: 'Sistem', keys: ['audit', 'backups', 'settings'], collapsible: true },
  { label: null, keys: ['profile'] },
];

export const SECTION_ICONS: Record<string, LucideIcon> = {
  summary: LayoutDashboard,
  registrations: UserCheck,
  planRequests: Wallet,
  stores: Store,
  users: Users,
  audit: ShieldAlert,
  backups: DatabaseBackup,
  whatsapp: MessageCircle,
  settings: Settings,
  profile: User,
};

/** The grouped menu links plus the sidebar frame; used as the desktop sidebar and inside the mobile drawer. */
export function AdminNav({ sections, current, notifications, systemOpen, onToggleSystem, onNavigate }: {
  sections: Record<string, AdminSection>;
  current: string;
  notifications?: AdminNotifications;
  systemOpen: boolean;
  onToggleSystem: () => void;
  onNavigate?: () => void;
}) {
  const renderNavLink = (key: string) => {
  const { href, menu } = sections[key]!;
  const Icon = SECTION_ICONS[key] ?? LayoutGrid;
  const badgeCount = key === 'registrations' ? (notifications?.waitingRegistrations ?? 0) : key === 'planRequests' ? (notifications?.waitingPlanRequests ?? 0) : 0;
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
          : 'text-sidebar-foreground/80 hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground'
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
  };

  const renderNavLinks = () => {
    const grouped = new Set(NAV_GROUPS.flatMap((group) => group.keys));
    const loose = Object.keys(sections).filter((key) => !grouped.has(key));
    return (
      <>
        {NAV_GROUPS.map((group) => {
          const keys = group.keys.filter((key) => sections[key]);
          if (keys.length === 0) return null;
          const hasCurrent = keys.includes(current);
          const open = !group.collapsible || systemOpen || hasCurrent;
          return (
            <div key={group.label ?? keys.join()} className={group.label ? 'mt-3 flex flex-col gap-1 first:mt-0' : 'flex flex-col gap-1'}>
              {group.label && (group.collapsible ? (
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => onToggleSystem()}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-xl px-3 text-xs font-semibold text-sidebar-foreground/60 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {group.label}
                  <ChevronRight aria-hidden className={`size-4 transition-transform ${open ? 'rotate-90' : ''}`} />
                </button>
              ) : (
                <p className="px-3 pt-1 pb-1 text-xs font-semibold text-sidebar-foreground/60">{group.label}</p>
              ))}
              {open && keys.map((key) => renderNavLink(key))}
            </div>
          );
        })}
        {loose.map((key) => renderNavLink(key))}
      </>
    );
  };

  return (
    <div className="flex h-full flex-col gap-5 bg-sidebar p-4 text-sidebar-foreground">
      <div className="flex items-center justify-between gap-2 border-b border-sidebar-foreground/15 pb-4">
        <Link
          href="/admin/ringkasan"
          onClick={onNavigate}
          className="inline-flex min-h-12 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <BrandLogo tone="dark" />
        </Link>
        <span className="rounded-full bg-sidebar-foreground/15 px-2.5 py-0.5 text-xs font-bold text-sidebar-foreground">
          Admin
        </span>
      </div>

      <div className="space-y-1">
        <p className="px-3 pb-1 text-xs font-semibold text-sidebar-foreground/60">
          Navigasi Utama
        </p>
        <nav aria-label="Menu admin" className="flex flex-col">
          {renderNavLinks()}
        </nav>
      </div>
    </div>
  );
}

'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/form-error';
import { useWide } from './use-wide';

export interface AdminSection { href: string; menu: string }

interface Props {
  sections: Record<string, AdminSection>;
  current: string;
  title: string;
  /** The menu belongs to a signed-in admin who has passed the authenticator code. */
  showMenu: boolean;
  /** "Keluar" is offered while signed in as an admin, also before the code is entered. */
  canLogout: boolean;
  leaving: boolean;
  logoutError?: string;
  onLogout: () => void;
  children: ReactNode;
}

/**
 * Phone and tablet: one column with the menu on top (as before). From 1024px: a sidebar with the menu and "Keluar",
 * and a wide content area for tables. Only pages that work are in the menu.
 */
export function AdminShell({ sections, current, title, showMenu, canLogout, leaving, logoutError, onLogout, children }: Props) {
  const wide = useWide();
  const sidebar = wide && showMenu;
  const links = Object.entries(sections).map(([key, { href, menu }]) => (
    <Button
      key={key}
      asChild
      variant={key === current ? 'default' : 'outline'}
      className={sidebar ? 'justify-start px-4' : 'px-2 text-center'}
    >
      <Link href={href} aria-current={key === current ? 'page' : undefined}>{menu}</Link>
    </Button>
  ));
  const logout = (
    <Button variant="ghost" className={sidebar ? 'mt-auto justify-start' : 'mt-6 w-full'} onClick={onLogout} loading={leaving}>
      Keluar
    </Button>
  );

  return (
    <div className={sidebar ? 'grid min-h-dvh grid-cols-[15rem_minmax(0,1fr)]' : undefined}>
      {sidebar && (
        <aside className="sticky top-0 flex h-dvh flex-col gap-4 border-r bg-card p-4">
          <p className="text-lg font-extrabold text-primary-strong">
            BakulanKu
            <span className="block text-sm font-semibold text-muted-foreground">Admin</span>
          </p>
          <nav aria-label="Menu admin" className="flex flex-col gap-2">{links}</nav>
          {logout}
          <FormError message={logoutError} />
        </aside>
      )}
      <main className="mx-auto w-full max-w-md px-4 py-6 md:max-w-3xl lg:max-w-5xl lg:px-8 lg:py-8">
        {showMenu && !sidebar && <nav aria-label="Menu admin" className="mb-4 grid grid-cols-2 gap-2">{links}</nav>}
        <h1 className="mb-4 text-2xl font-extrabold lg:text-3xl">{title}</h1>
        {children}
        {canLogout && !sidebar && logout}
        {!sidebar && <div className="mt-3"><FormError message={logoutError} /></div>}
      </main>
    </div>
  );
}

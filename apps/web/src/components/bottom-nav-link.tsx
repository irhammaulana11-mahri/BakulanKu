'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function BottomNavLink({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  const pathname = usePathname();
  // Tabs must not contain each other (e.g. "/pedagang" next to "/pedagang/produk"): both would count as current.
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex min-h-16 flex-col items-center justify-center gap-1 px-0.5 text-center text-[11px] leading-tight tracking-tight transition-colors min-[400px]:text-xs min-[400px]:tracking-normal',
        'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring',
        active ? 'font-extrabold text-primary-strong' : 'font-semibold text-muted-foreground hover:text-foreground',
      )}
    >
      {active && <span aria-hidden className="absolute top-0 h-1 w-8 rounded-b-full bg-primary" />}
      {children}
      {label}
    </Link>
  );
}

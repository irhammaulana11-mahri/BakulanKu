'use client';

import { Banknote, BarChart3, BookOpen, Medal, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export type CashSection = 'harian' | 'laporan' | 'untung_rugi' | 'terlaris' | 'shift';

const ITEMS: { id: CashSection; label: string; href: string; icon: typeof BookOpen }[] = [
  { id: 'harian', label: 'Kas Harian', href: '/pedagang/kas', icon: BookOpen },
  { id: 'laporan', label: 'Laporan Bulanan', href: '/pedagang/kas/laporan', icon: BarChart3 },
  { id: 'untung_rugi', label: 'Untung Rugi', href: '/pedagang/kas/untung-rugi', icon: TrendingUp },
  { id: 'terlaris', label: 'Terlaris', href: '/pedagang/kas/terlaris', icon: Medal },
  { id: 'shift', label: 'Shift', href: '/pedagang/kas/shift', icon: Banknote },
];

/**
 * Shared sub-navigation bar across daily cash, monthly report, and profit/loss views.
 */
export function CashSubnav({ current }: { current: CashSection }) {
  return (
    <nav
      aria-label="Navigasi menu kas"
      className="flex w-full items-center gap-1 overflow-x-auto rounded-t-2xl border-b border-border bg-card px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {ITEMS.map(({ id, label, href, icon: Icon }) => {
        const active = id === current;
        return (
          <Link
            key={id}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-12 shrink-0 items-center justify-center gap-2 border-b-2 px-3.5 py-2 text-xs whitespace-nowrap transition-colors sm:text-sm',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              active
                ? 'border-primary font-extrabold text-primary-strong'
                : 'border-transparent font-semibold text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

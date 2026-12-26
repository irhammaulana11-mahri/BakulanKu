'use client';

import { Store, User } from 'lucide-react';
import { cn } from '@/lib/utils';

export type MobileTab = 'user' | 'store';

export function ProfileMobileTabs({ value, onChange }: { value: MobileTab; onChange: (tab: MobileTab) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Bagian profil"
      className="flex w-full items-center gap-1 rounded-xl border border-border bg-card p-1 lg:hidden"
    >
      <button
        type="button"
        role="tab"
        aria-selected={value === 'user'}
        onClick={() => onChange('user')}
        className={cn(
          'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm',
          value === 'user'
            ? 'bg-primary text-primary-foreground shadow-xs'
            : 'text-muted-foreground hover:bg-surface hover:text-foreground',
        )}
      >
        <User aria-hidden className="size-4 shrink-0" />
        <span>Data Diri</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={value === 'store'}
        onClick={() => onChange('store')}
        className={cn(
          'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm',
          value === 'store'
            ? 'bg-primary text-primary-foreground shadow-xs'
            : 'text-muted-foreground hover:bg-surface hover:text-foreground',
        )}
      >
        <Store aria-hidden className="size-4 shrink-0" />
        <span>Lapak &amp; Lokasi</span>
      </button>
    </div>
  );
}

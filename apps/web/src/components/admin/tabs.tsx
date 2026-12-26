'use client';

import type { LucideIcon } from 'lucide-react';

export interface AdminTabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  badge?: number;
}

/**
 * Reusable accessible tab bar for switching between sub-views/menus on the same admin page.
 */
export function AdminTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  wrap = false,
}: {
  items: AdminTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  /** Few tabs: wrap onto a second row instead of scrolling sideways. */
  wrap?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex w-full max-w-full items-center gap-1 rounded-xl border border-border bg-chip/70 p-1 sm:inline-flex sm:w-auto sm:flex-wrap ${
        wrap ? 'flex-wrap' : 'flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
      }`}
    >
      {items.map(({ id, label, icon: Icon, badge }) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={`inline-flex min-h-12 ${wrap ? 'grow sm:grow-0' : 'shrink-0'} cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs whitespace-nowrap transition-colors sm:text-sm ${
              active
                ? 'bg-card font-extrabold text-foreground shadow-xs'
                : 'font-semibold text-muted-foreground hover:text-foreground'
            }`}
          >
            {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
            <span>{label}</span>
            {badge !== undefined && (
              <span
                className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  active ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground'
                }`}
              >
                {badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

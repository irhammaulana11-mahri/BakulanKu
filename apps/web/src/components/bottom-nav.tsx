import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';

export interface NavItem { href: string; label: string; icon: LucideIcon }

/** Only tabs that lead to a working page belong here. With none, the bar is not shown at all. */
export function BottomNav({ items }: { items: NavItem[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="Menu utama" className="fixed inset-x-0 bottom-0 border-t bg-card">
      <ul className="mx-auto flex max-w-md">
        {items.map(({ href, label, icon: Icon }) => (
          <li key={href} className="flex-1">
            <Link href={href} className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold text-muted-foreground">
              <Icon aria-hidden className="size-5" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

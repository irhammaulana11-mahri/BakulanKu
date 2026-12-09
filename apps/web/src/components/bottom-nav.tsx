import type { LucideIcon } from 'lucide-react';
import { BottomNavLink } from './bottom-nav-link';

export interface NavItem { href: string; label: string; icon: LucideIcon }

/** Only tabs that lead to a working page belong here. With none, the bar is not shown at all. */
export function BottomNav({ items }: { items: NavItem[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="Menu utama" className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 shadow-sm backdrop-blur">
      <ul className="mx-auto flex max-w-md">
        {items.map(({ href, label, icon: Icon }) => (
          <li key={href} className="flex-1">
            <BottomNavLink href={href} label={label}>
              <Icon aria-hidden className="size-5" />
            </BottomNavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

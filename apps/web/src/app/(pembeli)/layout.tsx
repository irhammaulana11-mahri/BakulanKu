import type { ReactNode } from 'react';
import { BottomNav, type NavItem } from '@/components/bottom-nav';

/**
 * Beranda, Pesanan, Bon, and Akun are not built yet, so the buyer has no tab to show (decision of the Product Owner,
 * 8 December 2026). Add a tab here only when its page works. The pages stay reachable by link.
 */
const items: NavItem[] = [];

export default function BuyerLayout({ children }: { children: ReactNode }) {
  return (<>{children}<BottomNav items={items} /></>);
}

import { ClipboardList, Menu, Package, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/bottom-nav';
import { ReauthProvider } from '@/components/merchant/reauth-provider';
import { SessionEndedProvider } from '@/components/merchant/session-ended-provider';

/** Kasir is not built yet, so it has no tab. Add it when the page works. */
const items = [
  { href: '/pedagang/pesanan', label: 'Pesanan', icon: ClipboardList },
  { href: '/pedagang/produk', label: 'Produk', icon: Package },
  { href: '/pedagang/kas', label: 'Kas', icon: Wallet },
  { href: '/pedagang/lainnya', label: 'Lainnya', icon: Menu },
];

export default function MerchantLayout({ children }: { children: ReactNode }) {
  return (<SessionEndedProvider><ReauthProvider>{children}<BottomNav items={items} /></ReauthProvider></SessionEndedProvider>);
}

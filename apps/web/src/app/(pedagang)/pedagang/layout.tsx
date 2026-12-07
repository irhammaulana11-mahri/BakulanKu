import { Calculator, ClipboardList, Menu, Package, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/bottom-nav';

const items = [
  { href: '/pedagang/pesanan', label: 'Pesanan', icon: ClipboardList },
  { href: '/pedagang/kasir', label: 'Kasir', icon: Calculator },
  { href: '/pedagang/produk', label: 'Produk', icon: Package },
  { href: '/pedagang/kas', label: 'Kas', icon: Wallet },
  { href: '/pedagang/lainnya', label: 'Lainnya', icon: Menu },
];

export default function MerchantLayout({ children }: { children: ReactNode }) {
  return (<>{children}<BottomNav items={items} /></>);
}

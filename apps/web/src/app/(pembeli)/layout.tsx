import { ClipboardList, House, NotebookPen, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/bottom-nav';

const items = [
  { href: '/beranda', label: 'Beranda', icon: House },
  { href: '/pesanan', label: 'Pesanan', icon: ClipboardList },
  { href: '/bon', label: 'Bon', icon: NotebookPen },
  { href: '/akun', label: 'Akun', icon: User },
];

export default function BuyerLayout({ children }: { children: ReactNode }) {
  return (<>{children}<BottomNav items={items} /></>);
}

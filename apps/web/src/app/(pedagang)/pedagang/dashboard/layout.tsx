import type { ReactNode } from 'react';
import { MerchantStoreProvider } from '@/components/merchant/merchant-store';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <MerchantStoreProvider>{children}</MerchantStoreProvider>;
}

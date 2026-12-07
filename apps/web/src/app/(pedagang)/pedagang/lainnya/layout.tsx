import type { ReactNode } from 'react';
import { MerchantStoreProvider } from '@/components/merchant/merchant-store';

export default function Layout({ children }: { children: ReactNode }) {
  return <MerchantStoreProvider>{children}</MerchantStoreProvider>;
}

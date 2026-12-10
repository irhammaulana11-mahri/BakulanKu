import type { ReactNode } from 'react';
import { MerchantShell } from '@/components/merchant/merchant-shell';
import { ReauthProvider } from '@/components/merchant/reauth-provider';
import { SessionEndedProvider } from '@/components/merchant/session-ended-provider';

export default function MerchantLayout({ children }: { children: ReactNode }) {
  return (
    <SessionEndedProvider>
      <ReauthProvider>
        <MerchantShell>{children}</MerchantShell>
      </ReauthProvider>
    </SessionEndedProvider>
  );
}

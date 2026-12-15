import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { MerchantShell } from '@/components/merchant/merchant-shell';
import { ReauthProvider } from '@/components/merchant/reauth-provider';
import { SessionEndedProvider } from '@/components/merchant/session-ended-provider';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export default async function MerchantLayout({ children }: { children: ReactNode }) {
  const headerList = await headers();
  const cookie = headerList.get('cookie');
  let initialSessionMissing = false;

  try {
    const res = await fetch(`${apiUrl}/v1/me`, {
      headers: cookie ? { cookie } : {},
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (res.status === 401) {
      initialSessionMissing = true;
    }
  } catch {
    // Fall back to client-side check when the internal API is unreachable (e.g., mocked browser tests).
  }

  return (
    <SessionEndedProvider>
      <ReauthProvider>
        <MerchantShell initialSessionMissing={initialSessionMissing}>{children}</MerchantShell>
      </ReauthProvider>
    </SessionEndedProvider>
  );
}

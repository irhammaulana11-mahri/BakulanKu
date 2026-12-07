'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, isLoginRequired } from '@/lib/api';
import { merchantAccess, pickMerchantStore, type MeStore, type MerchantAccess } from '@/lib/merchant/access';
import { useLoad } from '@/lib/use-load';

interface MerchantStoreValue {
  store: MeStore;
  access: MerchantAccess;
}

const MerchantStoreContext = createContext<MerchantStoreValue | null>(null);

export function useMerchantStore(): MerchantStoreValue {
  const value = useContext(MerchantStoreContext);
  if (!value) throw new Error('useMerchantStore needs <MerchantStoreProvider>');
  return value;
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-4 pt-8 pb-24">
      <h1 className="sr-only">Lapak saya</h1>
      {children}
    </main>
  );
}

/** Loads /me once for the merchant screens below it and picks the stall to work on. */
export function MerchantStoreProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const me = useLoad((signal) => api.request('getMe', { signal }), 'me');
  const store = me.data ? pickMerchantStore(me.data) : null;
  const value = useMemo(() => (store ? { store, access: merchantAccess(store) } : null), [store]);

  if (me.error) {
    if (isLoginRequired(me.error)) {
      return (
        <Frame>
          <StatusBlock
            kind="empty"
            title="Silakan masuk dulu"
            description="Masuk dengan nomor WhatsApp Anda untuk membuka lapak."
            action={<Button asChild><Link href={`/masuk?next=${pathname}`}>Masuk</Link></Button>}
          />
        </Frame>
      );
    }
    return <Frame><ErrorBlock error={me.error} onRetry={me.reload} retrying={me.loading} /></Frame>;
  }
  if (me.loading || !me.data) return <Frame><StatusBlock kind="loading" title="Memuat lapak…" /></Frame>;
  if (!value) {
    return (
      <Frame>
        <StatusBlock kind="empty" title="Anda belum punya lapak" description="Daftarkan lapak Anda dulu, atau minta pemilik lapak menambahkan Anda." />
      </Frame>
    );
  }
  return <MerchantStoreContext.Provider value={value}>{children}</MerchantStoreContext.Provider>;
}

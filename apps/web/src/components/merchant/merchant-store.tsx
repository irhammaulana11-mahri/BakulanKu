'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, isLoginRequired } from '@/lib/api';
import { merchantAccess, pickMerchantStore, workingStores, type MeStore, type MerchantAccess } from '@/lib/merchant/access';
import { wordsFor } from '@/lib/terms';
import { useLoad } from '@/lib/use-load';

interface MerchantStoreValue {
  store: MeStore;
  access: MerchantAccess;
  /** Every stall the user works in; more than one for an owner with further stalls. */
  stalls: MeStore[];
  /** Switches the stall the screens work on. Remembered on this device only: it is a convenience, not a right. */
  chooseStall: (storeId: string) => void;
  /** Reloads /me (after a stall was added). */
  reloadStalls: () => void;
}

const CHOICE_KEY = 'bk_lapak';
const remembered = () => { try { return window.localStorage.getItem(CHOICE_KEY); } catch { return null; } };

const MerchantStoreContext = createContext<MerchantStoreValue | null>(null);

/** Carries SSR knowledge of a missing session so client components skip a redundant 401 /v1/me fetch. */
export const MerchantSessionContext = createContext(false);

export function useMerchantStore(): MerchantStoreValue {
  const value = useContext(MerchantStoreContext);
  if (!value) throw new Error('useMerchantStore needs <MerchantStoreProvider>');
  return value;
}

/** Says a screen text in the words of the stall at work: a laundry's goods are "layanan". */
export function useSay(): (text: string) => string {
  const { store } = useMerchantStore();
  return useMemo(() => wordsFor(store.goodsCategory), [store.goodsCategory]);
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="w-full pb-24 lg:pb-4">
      <h1 className="sr-only">Lapak saya</h1>
      {children}
    </main>
  );
}

/** Loads /me once for the merchant screens below it and picks the stall to work on. */
export function MerchantStoreProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const sessionMissing = useContext(MerchantSessionContext);
  const me = useLoad((signal) => api.request('getMe', { signal }), sessionMissing ? null : 'me');
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const chooseStall = useCallback((storeId: string) => {
    setChosen(storeId);
    try { window.localStorage.setItem(CHOICE_KEY, storeId); } catch { /* a private window: the choice lasts until the page closes */ }
  }, []);
  const preferred = chosen === undefined ? (typeof window === 'undefined' ? null : remembered()) : chosen;
  const store = me.data ? pickMerchantStore(me.data, preferred) : null;
  const reloadStalls = me.reload;
  const stalls = useMemo(() => (me.data ? workingStores(me.data) : []), [me.data]);
  const value = useMemo(
    () => (store ? { store, access: merchantAccess(store), stalls, chooseStall, reloadStalls } : null),
    [store, stalls, chooseStall, reloadStalls],
  );

  // An admin who opened a stall address belongs on the admin page. (An admin who also runs a stall has a stall here and stays.)
  const adminWithoutStall = !!me.data?.user.isPlatformAdmin && !value;
  useEffect(() => { if (adminWithoutStall) router.replace('/admin'); }, [adminWithoutStall, router]);

  if (sessionMissing || (me.error && isLoginRequired(me.error))) {
    return (
      <Frame>
        <StatusBlock
          kind="empty"
          title="Silakan masuk dulu"
          description="Masuk dengan nomor WhatsApp Anda untuk membuka lapak."
          action={<Button asChild className="w-full sm:w-auto sm:min-w-44"><Link href={`/masuk?next=${pathname}`}>Masuk</Link></Button>}
        />
      </Frame>
    );
  }
  if (me.error) {
    return <Frame><ErrorBlock error={me.error} onRetry={me.reload} retrying={me.loading} /></Frame>;
  }
  if (me.loading || !me.data) return <Frame><StatusBlock kind="loading" title="Memuat lapak…" /></Frame>;
  if (adminWithoutStall) return <Frame><StatusBlock kind="loading" title="Membuka halaman admin…" /></Frame>;
  if (!value) {
    return (
      <Frame>
        <StatusBlock kind="empty" title="Anda belum punya lapak" description="Daftarkan lapak Anda dulu, atau minta pemilik lapak menambahkan Anda." />
      </Frame>
    );
  }
  return (
    <MerchantStoreContext.Provider value={value}>
      {value.store.asleep ? (
        <div role="status" className="mb-3">
          <div className="rounded-lg border border-dashed border-muted-foreground bg-muted p-3 text-sm">
            <p className="font-bold">Lapak ini sedang tidur</p>
            <p>Paket Juragan sedang tidak aktif, jadi lapak tambahan ini hanya bisa dilihat. Tidak ada pesanan baru yang masuk. Aktifkan lagi paket Juragan dari lapak utama untuk memakainya.</p>
          </div>
        </div>
      ) : null}
      {children}
    </MerchantStoreContext.Provider>
  );
}

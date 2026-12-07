'use client';

import { ChevronRight, CircleCheck, Circle } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { ShareLink } from './share-link';

export const FIRST_ITEMS = 5;

/** How many of the first five items are in; null while unknown, so nothing is claimed. */
function useFirstItems(): number | null {
  const { store, access } = useMerchantStore();
  const first = useLoad((signal) => api.request('listProducts', {
    params: { storeId: store.storeId }, query: { limit: FIRST_ITEMS }, signal,
  }), access.canEditProducts ? store.storeId : null);
  return first.data ? first.data.items.length : null;
}

/** On the order board until the stall has its first five items. */
export function FirstStepsBanner() {
  const items = useFirstItems();
  if (items === null || items >= FIRST_ITEMS) return null;
  return (
    <Link href="/pedagang/mulai" className="mb-3 flex min-h-16 items-center gap-3 rounded-lg bg-primary-soft p-3 text-primary-strong focus-visible:outline-2 focus-visible:outline-ring">
      <span className="flex-1">
        <span className="block font-bold">Siapkan lapak Anda</span>
        <span className="text-sm">{items} dari {FIRST_ITEMS} barang sudah diisi</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0" />
    </Link>
  );
}

function Step({ done, title, children }: { done: boolean; title: string; children: ReactNode }) {
  const Icon = done ? CircleCheck : Circle;
  return (
    <li className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-lg font-extrabold">
        <Icon aria-hidden className={done ? 'size-6 text-success' : 'size-6 text-muted-foreground'} />
        {title}
        {done && <span className="sr-only">(selesai)</span>}
      </h2>
      {children}
    </li>
  );
}

export function FirstSteps() {
  const { store, access } = useMerchantStore();
  const items = useFirstItems();
  return (
    <main className="mx-auto max-w-md px-4 pb-24">
      <PageHeader title="Panduan mulai" subtitle={store.name} backHref="/pedagang/pesanan" />
      <ol className="flex flex-col gap-5">
        <Step done={items !== null && items >= FIRST_ITEMS} title="Isi 5 barang pertama">
          {items !== null && <p>{Math.min(items, FIRST_ITEMS)} dari {FIRST_ITEMS} barang sudah diisi.</p>}
          {access.canEditProducts && <Button asChild><Link href="/pedagang/produk/baru">Tambah barang</Link></Button>}
        </Step>
        <Step done title="Cara bayar">
          <p>Pembeli bayar saat ambil, tunai atau QRIS di lapak. Tidak perlu diatur.</p>
        </Step>
        <Step done={false} title="Bagikan link toko">
          <ShareLink />
        </Step>
      </ol>
    </main>
  );
}

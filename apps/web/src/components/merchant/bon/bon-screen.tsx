'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { useLoad } from '@/lib/use-load';
import { CustomerDetail } from './customer-detail';
import { CustomerSheet } from './customer-sheet';

type Filter = 'semua' | 'berutang';

export function BonScreen() {
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('bon.lihat');
  const canManage = store.permissions.includes('bon.kelola');
  const inPlan = canUse('customer_credit', storePlan(store));
  const [filter, setFilter] = useState<Filter>('berutang');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);

  const enabled = allowed && inPlan;
  const q = search.trim();
  const list = useLoad(
    (signal) => api.request('listCustomers', {
      params: { storeId: store.storeId },
      query: { limit: 100, onlyOwing: filter === 'berutang' ? 'true' : 'false', ...(q ? { q } : {}) },
      signal,
    }),
    enabled ? `${store.storeId}:${filter}:${q}` : null,
  );

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <PageHeader title="Bon pelanggan" subtitle={store.name} backHref="/pedagang/lainnya" />
      {!allowed ? (
        <StatusBlock kind="empty" title="Akses bon dibatasi" description="Anda belum punya izin melihat bon pelanggan. Hubungi pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="customer_credit" title="Bon pelanggan">Catat siapa yang bon, terima cicilan, dan kirim pengingat lewat WhatsApp.</UpgradeHint>
      ) : (
        <>
          {canManage ? <Button type="button" size="lg" onClick={() => setAdding(true)}><Plus aria-hidden />Tambah pelanggan</Button> : null}
          <TextField label="Cari pelanggan" type="search" placeholder="Nama pelanggan" value={search} onChange={(event) => setSearch(event.target.value)} />
          <ChoiceChips legend="Tampilkan" name="bon-filter" value={filter} onChange={setFilter}
            options={[{ value: 'berutang', label: 'Masih bon' }, { value: 'semua', label: 'Semua pelanggan' }]} />
          {list.error ? <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} /> : null}
          {!list.data && !list.error ? <StatusBlock kind="loading" title="Memuat pelanggan…" /> : null}
          {list.data && list.data.items.length === 0 ? (
            <StatusBlock kind="empty" title={filter === 'berutang' && !q ? 'Tidak ada yang sedang bon' : 'Pelanggan tidak ditemukan'}
              description={filter === 'berutang' && !q ? 'Pelanggan yang bon akan muncul di sini beserta sisa utangnya.' : 'Coba kata lain, atau tampilkan semua pelanggan.'} />
          ) : null}
          <ul className="flex flex-col gap-2">
            {list.data?.items.map((customer) => (
              <li key={customer.id}>
                <button type="button" onClick={() => setViewing(customer.id)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-ring">
                  <span>
                    <span className="block font-bold">{customer.name}{customer.isActive ? '' : ' (nonaktif)'}</span>
                    <span className="block text-sm text-muted-foreground">{customer.balance > 0 ? `Bon ${formatRupiah(customer.balance)}` : 'Tidak ada bon'}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
          <CustomerSheet open={adding} onOpenChange={setAdding} storeId={store.storeId} onSaved={(id) => { list.reload(); setViewing(id); }} />
          {viewing ? <CustomerDetail customerId={viewing} onClose={() => setViewing(null)} onChanged={list.reload} /> : null}
        </>
      )}
    </main>
  );
}

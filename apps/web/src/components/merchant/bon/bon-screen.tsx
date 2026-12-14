'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { ChevronRight, Eye, Plus, Receipt, Search, Users, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { useLoad } from '@/lib/use-load';
import { CustomerDetail } from './customer-detail';
import { CustomerSheet } from './customer-sheet';

type Filter = 'semua' | 'berutang';

export function BonScreen() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const allowed = store.permissions.includes('bon.lihat');
  const canManage = store.permissions.includes('bon.kelola');
  const inPlan = canUse('customer_credit', storePlan(store));
  const [filter, setFilter] = useState<Filter>('berutang');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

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

  const items = list.data?.items ?? [];
  const paged = useClientPagination(items, 10);
  const owingCount = items.filter((c) => c.balance > 0).length;
  const totalBalance = items.reduce((sum, c) => sum + c.balance, 0);

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PageHeader
        title="Bon pelanggan"
        subtitle={`Catat piutang pelanggan, cicilan, dan pengingat WhatsApp ${store.name}.`}
        action={enabled && canManage ? (
          <Button type="button" onClick={() => setAdding(true)} className="gap-1.5">
            <Plus aria-hidden className="size-4" />
            Tambah pelanggan
          </Button>
        ) : undefined}
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Akses bon dibatasi" description="Anda belum punya izin melihat bon pelanggan. Hubungi pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="customer_credit" title="Bon pelanggan">Catat siapa yang bon, terima cicilan, dan kirim pengingat lewat WhatsApp.</UpgradeHint>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <AdminStatCard
              icon={Users}
              label="Pelanggan dimuat"
              value={items.length}
              hint="Sesuai filter"
              tone="primary"
              active={filter === 'semua'}
              onClick={() => { setFilter('semua'); paged.setPage(1); }}
            />
            <AdminStatCard
              icon={Receipt}
              label="Masih memiliki bon"
              value={owingCount}
              hint="Belum lunas"
              tone={owingCount > 0 ? 'warning' : 'success'}
              active={filter === 'berutang'}
              onClick={() => { setFilter('berutang'); paged.setPage(1); }}
            />
            <AdminStatCard icon={Wallet} label="Total sisa bon" value={formatRupiah(totalBalance)} hint="Akumulasi daftar ini" tone="warning" />
          </div>

          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="flex flex-col gap-3 border-b bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-sm">
                <label htmlFor="bon-search" className="sr-only">Cari pelanggan</label>
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="bon-search"
                  type="search"
                  autoComplete="off"
                  title="Cari nama pelanggan"
                  placeholder="Cari nama pelanggan…"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    paged.setPage(1);
                  }}
                  className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => { setSearch(''); paged.setPage(1); }}
                    aria-label="Hapus pencarian"
                    className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                )}
              </div>

              <div className="max-w-full overflow-x-auto pb-1 sm:shrink-0 sm:pb-0">
                <AdminTabs
                  ariaLabel="Filter daftar bon"
                  value={filter}
                  onChange={(next) => {
                    setFilter(next);
                    paged.setPage(1);
                  }}
                  items={[
                    { id: 'berutang', label: 'Masih bon' },
                    { id: 'semua', label: 'Semua pelanggan' },
                  ]}
                />
              </div>
            </div>

            {list.error ? (
              <div className="p-4">
                <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} />
              </div>
            ) : !list.data ? (
              <div className="p-4">
                <StatusBlock kind="loading" title="Memuat pelanggan…" />
              </div>
            ) : items.length === 0 ? (
              <div className="p-5">
                <StatusBlock
                  kind="empty"
                  title={filter === 'berutang' && !q ? 'Tidak ada yang sedang bon' : 'Pelanggan tidak ditemukan'}
                  description={filter === 'berutang' && !q ? 'Pelanggan yang bon akan muncul di sini beserta sisa utangnya.' : 'Coba kata lain, atau tampilkan semua pelanggan.'}
                />
              </div>
            ) : wide ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <caption className="sr-only">Daftar bon pelanggan</caption>
                  <thead className="border-b bg-surface">
                    <tr>
                      <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Pelanggan</th>
                      <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Status</th>
                      <th scope="col" className="px-5 py-3 text-right text-xs font-bold text-muted-foreground">Sisa Bon</th>
                      <th scope="col" className="px-5 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {paged.pageItems.map((customer) => (
                      <tr key={customer.id} className="transition-colors hover:bg-surface/80">
                        <td className="px-5 py-3">
                          <button
                            type="button"
                            onClick={() => setViewing(customer.id)}
                            className="cursor-pointer text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            {customer.name}
                          </button>
                          {!customer.isActive && (
                            <span className="ml-2 text-xs text-muted-foreground">(nonaktif)</span>
                          )}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <Badge tone={customer.balance > 0 ? 'warning' : 'success'}>
                            {customer.balance > 0 ? 'Ada bon' : 'Lunas'}
                          </Badge>
                        </td>
                        <td className="px-5 py-3 text-right text-sm font-extrabold tabular-nums whitespace-nowrap">
                          {customer.balance > 0 ? formatRupiah(customer.balance) : 'Rp 0'}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Lihat rincian ${customer.name}`}
                            title="Lihat rincian"
                            onClick={() => setViewing(customer.id)}
                          >
                            <Eye aria-hidden className="size-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <ul className="divide-y">
                {paged.pageItems.map((customer) => (
                  <li key={customer.id}>
                    <button
                      type="button"
                      onClick={() => setViewing(customer.id)}
                      className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 p-4 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span>
                        <span className="block font-bold">{customer.name}{customer.isActive ? '' : ' (nonaktif)'}</span>
                        <span className="block text-xs text-muted-foreground">
                          {customer.balance > 0 ? `Bon ${formatRupiah(customer.balance)}` : 'Tidak ada bon'}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {items.length > 0 && (
              <TablePagination
                embedded
                page={paged.page}
                pageSize={paged.pageSize}
                totalPages={paged.totalPages}
                totalItems={paged.totalItems}
                startIndex={paged.startIndex}
                endIndex={paged.endIndex}
                onPageChange={paged.setPage}
                onPageSizeChange={paged.setPageSize}
              />
            )}
          </div>

          <CustomerSheet
            open={adding}
            onOpenChange={setAdding}
            storeId={store.storeId}
            onSaved={(id) => {
              setNotice('Pelanggan baru ditambahkan.');
              list.reload();
              setViewing(id);
            }}
          />
          {viewing ? <CustomerDetail customerId={viewing} onClose={() => setViewing(null)} onChanged={list.reload} /> : null}
        </>
      )}
    </main>
  );
}

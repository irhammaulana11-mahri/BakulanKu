'use client';

import { PLAN_LABELS, STORE_STATUSES, type Plan } from '@bakulanku/shared';
import { CheckCircle2, Crown, ExternalLink, Eye, Lock, Search, ShieldAlert, Store as StoreIcon, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useAdminRefresh } from './admin-shell';
import { AdminStatCard } from './stat-card';
import { TablePagination, useClientPagination } from './table-pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { formatTime } from '@/app/(admin)/admin/labels';
import { planLine } from '@/lib/admin/subscription-form';
import { useWide } from './use-wide';
import { type Store, type Props, STATUS_LABEL, PLAN_TONE, useSearch, usePagedList, useDetail, initials } from './directory-shared';

export function StoreDirectory({ onAccessLost }: Props) {
  const wide = useWide();
  const search = useSearch();
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const list = usePagedList<Store>(
    (cursor) => api.request('listAdminStores', {
      query: {
        q: search.q, cursor,
        status: (status || undefined) as Store['status'] | undefined,
        plan: (plan || undefined) as Plan | undefined,
      },
    }),
    `${search.q}|${status}|${plan}`,
    onAccessLost,
  );
  const paged = useClientPagination(list.items, 10);
  const [previewStoreId, setPreviewStoreId] = useState<string | null>(null);
  const activeCount = list.items.filter((s) => s.status === 'aktif').length;
  const paidCount = list.items.filter((s) => s.plan !== 'pemula').length;

  useAdminRefresh({
    onRefresh: list.reload,
    loading: list.loading,
  });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard icon={StoreIcon} label="Toko dimuat" value={list.items.length} hint="Sesuai filter saat ini" tone="primary" />
        <AdminStatCard icon={CheckCircle2} label="Status aktif" value={activeCount} hint="Dari daftar dimuat" tone="success" />
        <AdminStatCard icon={Crown} label="Paket berbayar" value={paidCount} hint="Pedagang & Juragan" tone="warning" />
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-col gap-2.5 border-b bg-card p-4 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-sm">
            <label htmlFor="admin-store-search" className="sr-only">Cari toko</label>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="admin-store-search"
              type="search"
              autoComplete="off"
              placeholder="Cari toko, atau HP…"
              title="Cari toko berdasarkan nama toko, link toko, atau nomor HP pemilik"
              value={search.text}
              onChange={(event) => {
                search.setText(event.target.value);
                paged.setPage(1);
              }}
              className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {search.text && (
              <button
                type="button"
                onClick={() => {
                  search.setText('');
                  paged.setPage(1);
                }}
                aria-label="Hapus pencarian"
                className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <div className="sm:w-40">
              <label htmlFor="admin-store-status" className="sr-only">Status toko</label>
              <select
                id="admin-store-status"
                title="Saring toko berdasarkan status"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  paged.setPage(1);
                }}
                className="h-12 w-full cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                <option value="">Semua status</option>
                {STORE_STATUSES.map((value) => (
                  <option key={value} value={value}>{STATUS_LABEL[value]}</option>
                ))}
              </select>
            </div>

            <div className="sm:w-40">
              <label htmlFor="admin-store-plan" className="sr-only">Paket toko</label>
              <select
                id="admin-store-plan"
                title="Saring toko berdasarkan paket"
                value={plan}
                onChange={(event) => {
                  setPlan(event.target.value);
                  paged.setPage(1);
                }}
                className="h-12 w-full cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                <option value="">Semua paket</option>
                {(Object.keys(PLAN_LABELS) as Plan[]).map((value) => (
                  <option key={value} value={value}>{PLAN_LABELS[value]}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {wide ? paged.pageItems.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar toko</caption>
              <thead className="border-b bg-surface"><tr>
                {['Toko', 'Pemilik', 'Lokasi', 'Paket', 'Status', 'Daftar'].map((name) => (
                  <th key={name} scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">{name}</th>
                ))}
                <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
              </tr></thead>
              <tbody className="divide-y">
                {paged.pageItems.map((store) => (
                  <tr key={store.id} className="transition-colors hover:bg-surface/80">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setPreviewStoreId(store.id)}
                        className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong">
                          {initials(store.name)}
                        </span>
                        <span>
                          <span className="block">{store.name}</span>
                          <span className="block text-xs font-normal text-muted-foreground">/{store.slug}</span>
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-sm">{store.owner ? <>{store.owner.name}<span className="block text-xs text-muted-foreground">{store.owner.phone}</span></> : '-'}</td>
                    <td className="px-4 py-2.5 text-sm">{store.marketName ?? '-'}</td>
                    <td className="px-4 py-2.5"><Badge tone={PLAN_TONE[store.plan]}>{PLAN_LABELS[store.plan]}</Badge></td>
                    <td className="px-4 py-2.5"><Badge tone={store.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[store.status]}</Badge></td>
                    <td className="px-4 py-2.5 text-sm tabular-nums text-muted-foreground">{formatTime(store.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Pratinjau ${store.name}`}
                        title="Pratinjau detail"
                        onClick={() => setPreviewStoreId(store.id)}
                        className="text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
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
            {paged.pageItems.map((store) => (
              <li key={store.id}>
                <button
                  type="button"
                  onClick={() => setPreviewStoreId(store.id)}
                  className="block min-h-14 w-full cursor-pointer p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="block truncate font-bold">{store.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">{store.owner?.name ?? '-'} · {store.marketName ?? '-'}</span>
                  <span className="mt-1.5 flex gap-2">
                    <Badge tone={PLAN_TONE[store.plan]}>{PLAN_LABELS[store.plan]}</Badge>
                    <Badge tone={store.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[store.status]}</Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {list.loading && list.items.length === 0 && <div className="p-4"><StatusBlock kind="loading" title="Memuat toko…" /></div>}
        {!list.loading && list.error === undefined && list.items.length === 0 && <div className="p-4"><StatusBlock kind="empty" title="Tidak ada toko yang cocok." /></div>}
        {list.error !== undefined && <div className="p-4"><ErrorBlock error={list.error} onRetry={list.retry} retrying={list.loading} /></div>}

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
          hasMoreServer={Boolean(list.cursor && list.error === undefined)}
          loadingMore={list.loading}
          onLoadMoreServer={list.more}
        />
      </div>

      <StorePreviewDrawer
        storeId={previewStoreId}
        onClose={() => setPreviewStoreId(null)}
        onAccessLost={onAccessLost}
      />
    </div>
  );
}

function StorePreviewDrawer({
  storeId,
  onClose,
  onAccessLost,
}: {
  storeId: string | null;
  onClose: () => void;
  onAccessLost: (error: unknown) => void;
}) {
  return (
    <PreviewDrawer
      open={storeId !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Pratinjau Toko"
      subtitle="Ringkasan informasi lapak, langganan, dan akses dukungan."
      footer={
        storeId ? (
          <div className="grid w-full grid-cols-2 gap-2.5">
            <Button asChild variant="outline" className="gap-1.5 text-sm">
              <Link href={`/admin/audit?storeId=${storeId}`}>
                <ShieldAlert aria-hidden className="size-4 text-primary-strong" />
                Catatan audit
              </Link>
            </Button>
            <Button asChild className="gap-1.5 text-sm">
              <Link href={`/admin/toko/${storeId}`}>
                <ExternalLink aria-hidden className="size-4" />
                Buka penuh
              </Link>
            </Button>
          </div>
        ) : undefined
      }
    >
      {storeId && <StorePreviewBody storeId={storeId} onAccessLost={onAccessLost} />}
    </PreviewDrawer>
  );
}

function StorePreviewBody({
  storeId,
  onAccessLost,
}: {
  storeId: string;
  onAccessLost: (error: unknown) => void;
}) {
  const { data, error, loading, reload, lost } = useDetail(
    () => api.request('getAdminStore', { params: { targetStoreId: storeId } }),
    `store-${storeId}`,
    onAccessLost,
  );

  if (data) {
    const activePlan = data.effectivePlan ?? data.plan;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border bg-surface/60 p-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-base font-extrabold text-primary-strong"
          >
            {initials(data.name)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold tracking-tight">{data.name}</h3>
              <Badge tone={data.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[data.status]}</Badge>
              <Badge tone={PLAN_TONE[activePlan]}>{PLAN_LABELS[activePlan]}</Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              /{data.slug} · {data.marketName ?? 'Lokasi belum diisi'}{data.stall ? ` · ${data.stall}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">Anggota lapak</p>
            <p className="mt-1 text-base font-extrabold">{data.memberCount} orang</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">Produk di katalog</p>
            <p className="mt-1 text-base font-extrabold">{data.productCount} produk</p>
          </div>
        </div>

        <dl className="divide-y rounded-2xl border bg-card px-4">
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Link toko</dt>
            <dd className="font-bold break-all">/{data.slug}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Pemilik</dt>
            <dd className="text-right font-semibold">
              {data.owner ? `${data.owner.name} (${data.owner.phone})` : '-'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Pesanan online</dt>
            <dd className="font-semibold">{data.acceptsOnlineOrders ? 'Diterima' : 'Tidak diterima'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Paket aktif</dt>
            <dd className="text-right text-sm font-semibold">{planLine(data, formatTime)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Terdaftar</dt>
            <dd className="text-right text-sm font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
          </div>
        </dl>

        <div className="flex items-start gap-2.5 rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
          <span>
            Pratinjau bersifat baca-saja dan tercatat di audit. Untuk mengubah langganan atau membuka akses support, klik <strong>Buka halaman penuh</strong> di bawah.
          </span>
        </div>
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat toko…" />;
}

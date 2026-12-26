'use client';

import { Hash, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { BOARD_TABS, itemsSummary, sortForTab, uniqueOrders, type Order } from '@/lib/orders/board';
import { canHandOver, pickupHref } from '@/lib/orders/pickup';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { FirstStepsBanner } from '../settings/first-steps';
import { ACTIVE, ALL_ACTIVE_VIEW, FINISHED, monthKeyOf, STATUS_CHIPS, type ViewId } from './order-board-shared';
import { OrderBoardStats } from './order-board-stats';
import { OrderBoardToolbar } from './order-board-toolbar';
import { OrderCardList } from './order-card-list';
import { OrderPreviewDrawer } from './order-preview-drawer';
import { OrderTable } from './order-table';

/** New orders appear without the merchant touching the phone. */
const REFRESH_MS = 30_000;

async function fetchOrders(storeId: string, statuses: readonly Order['status'][], signal: AbortSignal) {
  const pages = await Promise.all(statuses.map((status) =>
    api.request('listMerchantOrders', { params: { storeId }, query: { status, limit: 100 }, signal })));
  return uniqueOrders(pages.flatMap((page) => page.items));
}

function useRefresh(reload: () => void) {
  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && reload();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload]);
}

export function OrderBoard() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const [tab, setTab] = useState<ViewId>('baru');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('');
  const [notice, setNotice] = useState('');
  const [previewOrderId, setPreviewOrderId] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState('');
  const active = useLoad((signal) => fetchOrders(store.storeId, ACTIVE, signal), store.storeId);
  const finished = useLoad((signal) => fetchOrders(store.storeId, FINISHED, signal), store.storeId);
  useRefresh(active.reload);

  /** Shows the new state at once, so a slow reload never leaves the old button to be tapped again. */
  function changed(result?: Order, message?: string) {
    if (message) setNotice(message);
    if (result && active.data) active.setData(active.data.map((o) => (o.id === result.id ? result : o)));
    active.reload();
    finished.reload();
  }

  const source = tab === 'selesai' ? finished : active;
  const current = tab === 'aktif' ? ALL_ACTIVE_VIEW : BOARD_TABS.find((t) => t.id === tab)!;
  const inTab = (orders: Order[], statuses: readonly Order['status'][]) => orders.filter((o) => statuses.includes(o.status));

  const filtered = useMemo(() => {
    if (!source.data) return null;
    let base = sortForTab(tab === 'aktif' ? 'baru' : tab, inTab(source.data, current.statuses));
    if (tab === 'selesai' && monthFilter) {
      base = base.filter((o) => monthKeyOf(o.createdAt) === monthFilter);
    }
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((o) =>
      o.buyerName.toLowerCase().includes(q)
      || o.buyerPhone.toLowerCase().includes(q)
      || o.code.toLowerCase().includes(q)
      || itemsSummary(o.items).toLowerCase().includes(q),
    );
  }, [source.data, tab, current.statuses, monthFilter, search]);

  const paged = useClientPagination(filtered ?? [], 10);
  const previewOrder = useMemo(
    () => (source.data ?? []).find((o) => o.id === previewOrderId) ?? null,
    [source.data, previewOrderId],
  );
  const today = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });
  const currentMonthKey = monthKeyOf(new Date().toISOString());
  const finishedThisMonthCount = useMemo(() => {
    if (!finished.data) return undefined;
    return finished.data.filter((o) => o.status === 'selesai' && monthKeyOf(o.createdAt) === currentMonthKey).length;
  }, [finished.data, currentMonthKey]);

  const countFor = (id: ViewId) => {
    if (id === 'selesai') return finishedThisMonthCount;
    if (!active.data) return undefined;
    if (id === 'aktif') return active.data.length;
    const target = BOARD_TABS.find((t) => t.id === id);
    return target ? inTab(active.data, target.statuses).length : undefined;
  };

  // An unknown count (still loading, or the load failed) is never shown as zero.
  const newCount = countFor('baru');
  const newOrdersNote =
    newCount === undefined
      ? active.error ? 'Daftar pesanan belum termuat' : 'Memuat pesanan…'
      : newCount > 0 ? `${newCount} perlu konfirmasi` : 'Tidak ada pesanan baru';

  function selectTab(next: ViewId) {
    setTab(next);
    paged.setPage(1);
  }

  const openPreview = (item: Order) => {
    setDrawerError('');
    setPreviewOrderId(item.id);
  };

  return (
    <main className="w-full space-y-6 pb-24 lg:pb-4">
      <PageHeader
        title="Pesanan"
        subtitle={`${today} · ${newOrdersNote}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {canHandOver(store) && (
              <Button asChild variant={(countFor('siap') ?? 0) > 0 ? 'default' : 'ghost'} className={cn('shrink-0 gap-2 text-sm', (countFor('siap') ?? 0) === 0 && 'border border-border bg-card text-foreground hover:bg-surface')}>
                <Link href={pickupHref()}>
                  <Hash aria-hidden className="size-4" />
                  Kode ambil
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              loading={active.loading || finished.loading}
              aria-label="Segarkan daftar pesanan"
              title="Segarkan"
              onClick={() => {
                active.reload();
                finished.reload();
              }}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              {!(active.loading || finished.loading) && <RefreshCw aria-hidden className="size-4" />}
            </Button>
          </div>
        }
      />
      <FirstStepsBanner />

      <OrderBoardStats
        counts={{ baru: countFor('baru'), siapkan: countFor('siapkan'), siap: countFor('siap'), finishedThisMonth: finishedThisMonthCount }}
        tab={tab}
        canHandOver={canHandOver(store)}
        onSelect={selectTab}
      />

      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
      {filtered && !!source.error && (
        <FormError message={`Daftar belum diperbarui. ${errorMessage(source.error)}`} />
      )}

      {/* Orders card */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <OrderBoardToolbar
          search={search}
          monthFilter={monthFilter}
          tab={tab}
          items={STATUS_CHIPS.map((t) => ({ id: t.id, label: t.label, badge: countFor(t.id) }))}
          onSearch={(value) => { setSearch(value); paged.setPage(1); }}
          onMonth={(value) => { setMonthFilter(value); paged.setPage(1); }}
          onTab={selectTab}
        />

        {!filtered ? (
          <div className="p-4">
            {source.error ? (
              <ErrorBlock error={source.error} onRetry={source.reload} retrying={source.loading} />
            ) : (
              <StatusBlock kind="loading" title="Memuat pesanan…" />
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-4">
            <StatusBlock
              kind="empty"
              title={search.trim() ? 'Tidak ada pesanan yang cocok dengan pencarian.' : current.empty}
              description={search.trim() ? 'Coba kata kunci lain atau hapus pencarian.' : tab === 'baru' ? 'Bagikan link toko Anda agar pembeli bisa memesan.' : undefined}
            />
          </div>
        ) : wide ? (
          <OrderTable orders={paged.pageItems} onChanged={changed} onPreview={openPreview} />
        ) : (
          <OrderCardList orders={paged.pageItems} onChanged={changed} onPreview={openPreview} />
        )}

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
      </div>

      <OrderPreviewDrawer
        previewOrder={previewOrder}
        error={drawerError}
        onClose={() => setPreviewOrderId(null)}
        onChanged={changed}
        onError={setDrawerError}
      />
    </main>
  );
}

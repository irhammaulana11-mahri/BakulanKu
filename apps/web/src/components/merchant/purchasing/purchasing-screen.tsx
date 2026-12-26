'use client';

import { canUse } from '@bakulanku/shared';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError, api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { fetchAllProducts } from '@/lib/products/fetch';
import { formatCashDate } from '@/lib/merchant/cash';
import { purchasable } from '@/lib/merchant/purchase';
import { useLoad } from '@/lib/use-load';
import { PurchaseDetail } from './purchase-detail';
import { PurchaseMobileList } from './purchase-mobile-list';
import { PurchaseStatCards } from './purchase-stat-cards';
import type { StatusFilter } from './purchase-status-filter';
import { PurchaseTable } from './purchase-table';
import { PurchaseToolbar } from './purchase-toolbar';

export function PurchasingScreen() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const allowed = store.permissions.includes('kulakan.catat');
  const canVoid = store.permissions.includes('kulakan.batalkan');
  const inPlan = canUse('purchasing', storePlan(store));
  const [viewing, setViewing] = useState<string | null>(null);
  const [voiding, setVoiding] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('saved') === '1') {
      setNotice('Kulakan berhasil dicatat.');
      params.delete('saved');
      const qs = params.toString();
      window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    }
  }, []);

  const enabled = allowed && inPlan;
  const list = useLoad((signal) => api.request('listPurchases', { params: { storeId: store.storeId }, query: { limit: 50 }, signal }), enabled ? store.storeId : null);
  const products = useLoad((signal) => fetchAllProducts(store.storeId, signal), enabled ? `${store.storeId}:p` : null);
  const suppliers = useLoad((signal) => api.request('listSuppliers', { params: { storeId: store.storeId }, query: { limit: 100, includeInactive: 'false' }, signal }), enabled ? `${store.storeId}:s` : null);

  const rawItems = list.data?.items;
  const filtered = useMemo(() => {
    const items = rawItems ?? [];
    const needle = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter === 'aktif' && item.voidedAt) return false;
      if (statusFilter === 'batal' && !item.voidedAt) return false;
      if (!needle) return true;
      return (
        (item.supplierName ?? '').toLowerCase().includes(needle)
        || formatCashDate(item.date).toLowerCase().includes(needle)
      );
    });
  }, [rawItems, search, statusFilter]);

  const paged = useClientPagination(filtered, 10);
  const allItems = rawItems ?? [];
  const activeItems = allItems.filter((item) => !item.voidedAt);
  const activeTotal = activeItems.reduce((sum, item) => sum + item.total, 0);

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PageHeader
        title="Kulakan"
        subtitle={`Catat belanja stok barang dan hitung harga modal otomatis untuk ${store.name}.`}
        action={enabled ? (
          !products.data || purchasable(products.data).length === 0 ? (
            <Button type="button" disabled className="gap-1.5">
              <Plus aria-hidden className="size-4" />
              Catat kulakan
            </Button>
          ) : (
            <Button asChild className="gap-1.5">
              <Link href="/pedagang/kulakan/baru">
                <Plus aria-hidden className="size-4" />
                Catat kulakan
              </Link>
            </Button>
          )
        ) : undefined}
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Akses kulakan dibatasi" description="Anda belum punya izin mencatat kulakan. Hubungi pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="purchasing" title="Catat kulakan">Catat belanja barang: stok bertambah dan harga modal dihitung otomatis.</UpgradeHint>
      ) : (
        <>
          <PurchaseStatCards
            activeCount={activeItems.length} activeTotal={activeTotal} supplierCount={suppliers.data?.items.length ?? 0}
            statusFilter={statusFilter} onFilter={(next) => { setStatusFilter(next); paged.setPage(1); }}
          />

          {products.data && purchasable(products.data).length === 0 ? (
            <StatusBlock kind="empty" title="Belum ada barang yang dicatat stoknya" description="Nyalakan pencatatan stok di pengaturan barang, lalu catat kulakannya di sini." />
          ) : null}

          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <PurchaseToolbar
              search={search} onSearchChange={(value) => { setSearch(value); paged.setPage(1); }}
              statusFilter={statusFilter} onStatusChange={(next) => { setStatusFilter(next); paged.setPage(1); }}
              total={allItems.length} activeCount={activeItems.length}
            />

            {list.error ? (
              <div className="p-4">
                <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} />
              </div>
            ) : !list.data ? (
              <div className="p-4">
                <StatusBlock kind="loading" title="Memuat kulakan…" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-5">
                <StatusBlock
                  kind="empty"
                  title={search.trim() ? 'Kulakan tidak ditemukan' : 'Belum ada kulakan'}
                  description={search.trim() ? 'Coba kata pencarian yang lain.' : 'Catat belanja barang Anda di sini. Stok dan uang keluar ikut tercatat.'}
                />
              </div>
            ) : wide ? (
              <PurchaseTable items={paged.pageItems} onView={setViewing} />
            ) : (
              <PurchaseMobileList items={paged.pageItems} onView={setViewing} />
            )}

            {filtered.length > 0 && (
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

          {viewing ? (
            <PurchaseDetail
              id={viewing}
              onClose={() => setViewing(null)}
              canVoid={canVoid}
              onVoid={() => {
                setVoiding(viewing);
                setViewing(null);
              }}
            />
          ) : null}

          <ReasonSheet
            open={voiding !== null}
            onOpenChange={(open) => !open && setVoiding(null)}
            title="Batalkan kulakan?"
            description="Stok, pengeluaran, dan uang keluar dibalik. Tidak bisa bila sebagian barangnya sudah terjual."
            label="Alasan pembatalan"
            placeholder="Contoh: Barang tidak jadi dikirim"
            submitLabel="Ya, batalkan kulakan"
            onSubmitReason={async (reason) => {
              if (!voiding) return;
              try {
                await api.request('voidPurchase', { params: { storeId: store.storeId, purchaseId: voiding }, body: { reason } });
                setNotice('Kulakan berhasil dibatalkan.');
                list.reload();
                products.reload();
              } catch (error) {
                if (error instanceof ApiError && error.status === 409) list.reload();
                throw error;
              }
            }}
          />
        </>
      )}
    </main>
  );
}

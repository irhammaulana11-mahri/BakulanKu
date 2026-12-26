'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useMemo, useState } from 'react';
import { type AdminTabItem } from '@/components/admin/tabs';
import { ErrorBlock } from '@/components/error-block';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { PosHistoryList } from './pos-history-list';
import { PosHistoryPagination } from './pos-history-pagination';
import type { HistoryFilter, HistoryPageSize, SaleItem } from './pos-history-shared';
import { PosHistoryStats } from './pos-history-stats';
import { PosHistoryToolbar } from './pos-history-toolbar';
import { PosSalePreviewDrawer } from './pos-sale-preview-drawer';

/** The sales made at the stall on one day, newest first. The owner can take one back within 10 minutes. */
export function PosHistory({ embedded = false }: { embedded?: boolean }) {
  const { store } = useMerchantStore();
  const storeProfile = useLoad((signal) => api.request('getStore', { params: { slug: store.slug }, signal }), store.slug);
  const storeMeta: ReceiptStoreMeta = {
    slug: store.slug,
    marketName: storeProfile.data?.marketName,
    stall: storeProfile.data?.stall,
  };
  const [date, setDate] = useState('');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<HistoryFilter>('semua');
  const [pageSize, setPageSize] = useState<HistoryPageSize>(10);
  const [page, setPage] = useState(1);
  const [taking, setTaking] = useState<string | null>(null);
  const [previewSale, setPreviewSale] = useState<SaleItem | null>(null);
  const [printError, setPrintError] = useState('');
  const [notice, setNotice] = useState('');
  const canVoid = store.permissions.includes('pesanan.batalkan');
  const list = useLoad(
    (signal) => api.request('listPosSales', { params: { storeId: store.storeId }, query: date ? { date } : {}, signal }),
    `${store.storeId}:${date}`,
  );
  const sales = useMemo(() => list.data?.items ?? [], [list.data]);
  const completedCount = useMemo(() => sales.filter((s) => s.status === 'selesai').length, [sales]);
  const cancelledCount = useMemo(() => sales.filter((s) => s.status === 'dibatalkan').length, [sales]);
  const filteredSales = useMemo(() => {
    const query = q.trim().toLowerCase();
    return sales.filter((sale) => {
      if (statusFilter !== 'semua' && sale.status !== statusFilter) return false;
      if (!query) return true;
      const numMatch = String(sale.number).includes(query.replace('#', ''));
      const itemMatch = sale.items.some((i) => i.productName.toLowerCase().includes(query));
      return numMatch || itemMatch;
    });
  }, [sales, q, statusFilter]);
  const totalItems = filteredSales.length;
  const perPage = pageSize === 'semua' ? Math.max(totalItems, 1) : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * perPage;
  const visibleSales = filteredSales.slice(startIndex, startIndex + perPage);
  const taken = sales.find((sale) => sale.id === taking);

  const statusTabs: AdminTabItem<HistoryFilter>[] = [
    { id: 'semua', label: 'Semua', badge: sales.length },
    { id: 'selesai', label: 'Selesai', badge: completedCount },
    { id: 'dibatalkan', label: 'Dibatalkan', badge: cancelledCount },
  ];

  function openPreview(sale: SaleItem) {
    setPrintError('');
    setPreviewSale(sale);
  }

  let body;
  if (list.error) {
    body = (
      <div className="p-4">
        <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} />
      </div>
    );
  } else if (!list.data) {
    body = (
      <div className="p-4">
        <StatusBlock kind="loading" title="Memuat penjualan…" />
      </div>
    );
  } else if (sales.length === 0) {
    body = (
      <div className="p-4">
        <StatusBlock kind="empty" title="Belum ada transaksi di tanggal ini" description="Penjualan dari Kasir pada tanggal ini akan muncul di sini." />
      </div>
    );
  } else if (filteredSales.length === 0) {
    body = (
      <div className="p-4">
        <StatusBlock kind="empty" title="Tidak ada transaksi yang cocok" description="Ubah kata kunci pencarian atau filter status." />
      </div>
    );
  } else {
    body = <PosHistoryList sales={visibleSales} canVoid={canVoid} onPreview={openPreview} onVoid={setTaking} />;
  }

  const setFilter = (next: HistoryFilter) => {
    setStatusFilter(next);
    setPage(1);
  };

  const content = (
    <div className="space-y-4">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PosHistoryStats
        loaded={Boolean(list.data)}
        total={list.data?.total ?? 0}
        completedCount={completedCount}
        cancelledCount={cancelledCount}
        statusFilter={statusFilter}
        onFilter={setFilter}
      />

      {/* Unified Table Card matching Pesanan */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <PosHistoryToolbar
          q={q}
          dateValue={date || list.data?.date || todayIsoDate()}
          statusFilter={statusFilter}
          statusTabs={statusTabs}
          onQChange={(value) => { setQ(value); setPage(1); }}
          onDateChange={(nextDate) => { setDate(nextDate); setPage(1); }}
          onFilter={setFilter}
        />

        {body}

        {list.data && totalItems > 0 && (
          <PosHistoryPagination
            startIndex={startIndex}
            perPage={perPage}
            totalItems={totalItems}
            pageSize={pageSize}
            currentPage={currentPage}
            totalPages={totalPages}
            onPageSize={(size) => { setPageSize(size); setPage(1); }}
            onPrevious={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
          />
        )}
      </div>

      <PosSalePreviewDrawer
        sale={previewSale}
        storeId={store.storeId}
        storeName={store.name}
        storeMeta={storeMeta}
        printError={printError}
        onNotice={setNotice}
        onPrintError={setPrintError}
        onClose={() => setPreviewSale(null)}
      />

      <ReasonSheet
        open={taking !== null}
        onOpenChange={(open) => !open && setTaking(null)}
        title={taken ? `Batalkan penjualan #${taken.number}?` : 'Batalkan penjualan?'}
        description="Barangnya kembali ke stok. Uangnya dibalik di buku kas, atau bonnya dikurangi bila ini bon. Tercatat di riwayat aktivitas."
        label="Alasan pembatalan"
        placeholder="Contoh: Pembeli batal, barang dikembalikan"
        submitLabel="Ya, batalkan"
        onSubmitReason={async (reason) => {
          if (!taken) return;
          await api.request('voidPosSale', { params: { storeId: store.storeId, orderId: taken.id }, body: { reason } });
          setNotice(`Penjualan #${taken.number} dibatalkan.`);
          list.reload();
        }}
      />
    </div>
  );

  if (embedded) return content;

  return (
    <main className="w-full pb-24">
      <PageHeader title="Penjualan kasir" subtitle={list.data ? `Total ${formatRupiah(list.data.total)}` : undefined} backHref="/pedagang/kasir" />
      {content}
    </main>
  );
}

'use client';

import { POS_VOID_WINDOW_HOURS, formatRupiah } from '@bakulanku/shared';
import { Ban, CheckCircle2, ChevronLeft, ChevronRight, MoreVertical, Printer, ReceiptText, Search, X, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { PrinterStatusBar, ReceiptPrintActions, ThermalReceiptCard } from '@/components/merchant/thermal-receipt';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError, api, type ResponseOf } from '@/lib/api';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';

type SaleItem = ResponseOf<'listPosSales'>['items'][number];
type HistoryFilter = 'semua' | 'selesai' | 'dibatalkan';
type HistoryPageSize = 10 | 20 | 50 | 'semua';

const PAGE_SIZE_OPTIONS: { value: HistoryPageSize; label: string }[] = [
  { value: 10, label: '10 / halaman' },
  { value: 20, label: '20 / halaman' },
  { value: 50, label: '50 / halaman' },
  { value: 'semua', label: 'Semua' },
];

const STATUS_OPTIONS: { value: HistoryFilter; label: string }[] = [
  { value: 'semua', label: 'Semua status' },
  { value: 'selesai', label: 'Selesai' },
  { value: 'dibatalkan', label: 'Dibatalkan' },
];

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
const fullDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' });

const controlClass =
  'h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none';

function itemsSummary(sale: SaleItem): string {
  return sale.items.filter((i) => i.status === 'tersedia').map((i) => i.productName).join(', ');
}

const VOID_WINDOW_MS = POS_VOID_WINDOW_HOURS * 60 * 60 * 1000;
const VOID_SOON_MS = 3 * 60 * 60 * 1000;

/** Whether a completed till sale is still within the void window. */
export function canTakeBack(sale: Pick<SaleItem, 'status' | 'createdAt'>, now = Date.now()): boolean {
  if (sale.status !== 'selesai') return false;
  return now - new Date(sale.createdAt).getTime() <= VOID_WINDOW_MS;
}

/** The sales made at the stall on one day, newest first. The owner can take one back from here, for a mistake found later. */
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
  const [menuFor, setMenuFor] = useState<string | null>(null);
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
  const now = Date.now();
  const takenDeadline = taken ? new Date(new Date(taken.createdAt).getTime() + VOID_WINDOW_MS) : null;
  const remainingMs = takenDeadline ? takenDeadline.getTime() - now : 0;
  const voidDeadlineNotice = takenDeadline && remainingMs > 0 && remainingMs < VOID_SOON_MS
    ? ` Bisa dibatalkan sampai pukul ${clock.format(takenDeadline)}.` : '';

  function openPreview(sale: SaleItem) {
    setPrintError('');
    setMenuFor(null);
    setPreviewSale(sale);
  }

  function SaleActions({ sale }: { sale: SaleItem }) {
    const canVoidThis = canVoid && canTakeBack(sale, now);
    // Past the window the menu is gone; say why, so the owner knows where the correction goes.
    const pastWindow = canVoid && sale.status === 'selesai' && !canVoidThis;
    return (
      <div className="relative flex flex-wrap items-center justify-end gap-1.5">
        <Button
          type="button"
          variant="outline"
          onClick={() => openPreview(sale)}
          aria-label={`Lihat dan cetak struk #${sale.number}`}
          title="Lihat & cetak struk"
          className="gap-1.5 border border-border bg-card px-3.5 text-foreground hover:bg-surface"
        >
          <Printer aria-hidden className="size-4" />
          <span className="md:sr-only">Struk</span>
        </Button>
        {pastWindow && (
          <p className="w-full text-xs leading-relaxed text-muted-foreground">
            Sudah lewat {POS_VOID_WINDOW_HOURS} jam, tidak bisa dibatalkan lagi. Untuk koreksi, catat di buku kas.
          </p>
        )}
        {canVoidThis && (
          <>
            <button
              type="button"
              aria-label={`Menu lainnya untuk #${sale.number}`}
              aria-haspopup="menu"
              aria-expanded={menuFor === sale.id}
              onClick={() => setMenuFor(menuFor === sale.id ? null : sale.id)}
              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <MoreVertical aria-hidden className="size-4" />
            </button>
            {menuFor === sale.id && (
              <>
                <button type="button" aria-label="Tutup menu" onClick={() => setMenuFor(null)} className="fixed inset-0 z-20 cursor-default" />
                <div role="menu" className="absolute top-full right-0 z-30 mt-1 w-56 rounded-xl border border-border bg-card p-1 shadow-lg">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuFor(null);
                      setTaking(sale.id);
                    }}
                    className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-sm font-bold text-destructive hover:bg-surface"
                  >
                    <Ban aria-hidden className="size-4" />
                    Batalkan transaksi
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    );
  }

  let body;
  if (list.error) body = <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} />;
  else if (!list.data) body = <StatusBlock kind="loading" title="Memuat penjualan…" />;
  else if (sales.length === 0) body = <StatusBlock kind="empty" title="Belum ada transaksi di tanggal ini" description="Penjualan dari Kasir pada tanggal ini akan muncul di sini." />;
  else if (filteredSales.length === 0) body = <StatusBlock kind="empty" title="Tidak ada transaksi yang cocok" description="Ubah kata kunci pencarian atau filter status." />;
  else {
    body = (
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        {/* Tablet & desktop: compact table */}
        <table className="hidden w-full text-sm md:table">
          <thead className="border-b bg-surface/60 text-left text-xs font-bold text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-3">No. struk</th>
              <th scope="col" className="px-3 py-3">Jam</th>
              <th scope="col" className="px-3 py-3">Barang</th>
              <th scope="col" className="px-3 py-3">Status</th>
              <th scope="col" className="px-3 py-3 text-right">Total</th>
              <th scope="col" className="px-4 py-3 text-right"><span className="sr-only">Aksi</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {visibleSales.map((sale) => {
              const cancelled = sale.status === 'dibatalkan';
              return (
                <tr key={sale.id} className="align-middle">
                  <td className="px-4 py-3 font-extrabold tabular-nums text-foreground">#{sale.number}</td>
                  <td className="px-3 py-3 tabular-nums text-muted-foreground">{clock.format(new Date(sale.createdAt))}</td>
                  <td className="max-w-xs px-3 py-3 text-muted-foreground">
                    <span className="line-clamp-2 break-words">{itemsSummary(sale)}</span>
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={cancelled ? 'warning' : 'success'}>{cancelled ? 'Dibatalkan' : 'Selesai'}</Badge>
                  </td>
                  <td className={cn('px-3 py-3 text-right font-extrabold tabular-nums text-foreground', cancelled && 'text-muted-foreground line-through')}>
                    {formatRupiah(sale.finalTotal ?? sale.estimatedTotal)}
                  </td>
                  <td className="px-4 py-3"><div className="flex justify-end"><SaleActions sale={sale} /></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Phone: two-line cards */}
        <ul className="divide-y md:hidden">
          {visibleSales.map((sale) => {
            const cancelled = sale.status === 'dibatalkan';
            return (
              <li key={sale.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-extrabold tabular-nums text-foreground">#{sale.number}</p>
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">{clock.format(new Date(sale.createdAt))}</span>
                      <Badge tone={cancelled ? 'warning' : 'success'}>{cancelled ? 'Dibatalkan' : 'Selesai'}</Badge>
                    </div>
                    <p className="line-clamp-2 break-words text-sm text-muted-foreground">{itemsSummary(sale)}</p>
                  </div>
                  <p className={cn('shrink-0 text-base font-extrabold tabular-nums text-foreground', cancelled && 'text-muted-foreground line-through')}>
                    {formatRupiah(sale.finalTotal ?? sale.estimatedTotal)}
                  </p>
                </div>
                <SaleActions sale={sale} />
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const content = (
    <div className="space-y-4">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          icon={ReceiptText}
          label="Total penjualan"
          value={list.data ? formatRupiah(list.data.total) : '—'}
          hint="Penjualan kasir pada tanggal dipilih"
          tone="primary"
          active={statusFilter === 'semua'}
          onClick={() => { setStatusFilter('semua'); setPage(1); }}
        />
        <AdminStatCard
          icon={CheckCircle2}
          label="Transaksi selesai"
          value={list.data ? completedCount : '—'}
          hint="Masuk kas & mengurangi stok"
          tone="success"
          active={statusFilter === 'selesai'}
          onClick={() => { setStatusFilter('selesai'); setPage(1); }}
        />
        <AdminStatCard
          icon={XCircle}
          label="Dibatalkan"
          value={list.data ? cancelledCount : '—'}
          hint="Stok & kas dikembalikan"
          tone={cancelledCount > 0 ? 'warning' : 'neutral'}
          active={statusFilter === 'dibatalkan'}
          onClick={() => { setStatusFilter('dibatalkan'); setPage(1); }}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border bg-card p-4 shadow-card sm:grid-cols-12">
        <div className="relative sm:col-span-12 lg:col-span-6">
          <label htmlFor="pos-history-search" className="sr-only">Cari transaksi</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="pos-history-search"
            type="search"
            value={q}
            onChange={(event) => { setQ(event.target.value); setPage(1); }}
            placeholder="Cari #struk atau barang"
            className={cn(controlClass, 'pr-10 pl-10')}
          />
          {q && (
            <button
              type="button"
              onClick={() => { setQ(''); setPage(1); }}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <div className="sm:col-span-6 lg:col-span-3">
          <label htmlFor="pos-history-date" className="sr-only">Tanggal</label>
          <input
            id="pos-history-date"
            type="date"
            value={date || list.data?.date || ''}
            onChange={(event) => { setDate(event.target.value); setPage(1); }}
            className={controlClass}
          />
        </div>
        <div className="sm:col-span-6 lg:col-span-3">
          <label htmlFor="pos-history-status" className="sr-only">Filter status transaksi</label>
          <select
            id="pos-history-status"
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value as HistoryFilter); setPage(1); }}
            className={controlClass}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
      </div>

      {body}

      {list.data && totalItems > 0 && (
        <nav aria-label="Halaman histori transaksi" className="flex flex-col gap-3 rounded-2xl border bg-card px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs tabular-nums text-muted-foreground">
            Menampilkan {startIndex + 1}–{Math.min(startIndex + perPage, totalItems)} dari {totalItems} transaksi
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="pos-history-per-page" className="sr-only">Jumlah transaksi per halaman</label>
            <select
              id="pos-history-per-page"
              value={String(pageSize)}
              onChange={(event) => {
                const value = event.target.value;
                setPageSize(value === 'semua' ? 'semua' : (Number(value) as HistoryPageSize));
                setPage(1);
              }}
              className={cn(controlClass, 'w-auto')}
            >
              {PAGE_SIZE_OPTIONS.map((option) => (
                <option key={String(option.value)} value={String(option.value)}>{option.label}</option>
              ))}
            </select>
            {totalPages > 1 && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Halaman sebelumnya"
                  className="border border-border bg-card px-3 text-foreground hover:bg-surface"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <span className="text-xs font-bold tabular-nums text-muted-foreground">
                  {currentPage} / {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Halaman berikutnya"
                  className="border border-border bg-card px-3 text-foreground hover:bg-surface"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
        </nav>
      )}

      <PreviewDrawer
        open={previewSale !== null}
        onOpenChange={(open) => !open && setPreviewSale(null)}
        title={previewSale ? `Struk Penjualan #${previewSale.number}` : 'Struk'}
        subtitle={previewSale ? `${store.name} · ${fullDate.format(new Date(previewSale.createdAt))}` : undefined}
        footer={previewSale ? (
          <div className="w-full space-y-2">
            <ReceiptPrintActions
              order={previewSale}
              storeId={store.storeId}
              storeName={store.name}
              storeMeta={storeMeta}
              onBrowserPrint={() => setNotice('Jendela cetak struk dibuka.')}
              onBluetoothSuccess={() => setNotice('Struk dikirim ke printer Bluetooth.')}
              onError={setPrintError}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewSale(null)}
              className="w-full border border-border bg-card text-foreground hover:bg-surface"
            >
              Tutup
            </Button>
          </div>
        ) : undefined}
      >
        {previewSale && (
          <div className="space-y-4">
            <PrinterStatusBar storeId={store.storeId} />
            <FormError message={printError} />
            <ThermalReceiptCard
              order={previewSale}
              storeId={store.storeId}
              storeName={store.name}
              storeMeta={storeMeta}
            />
          </div>
        )}
      </PreviewDrawer>

      <ReasonSheet
        open={taking !== null}
        onOpenChange={(open) => !open && setTaking(null)}
        title={taken ? `Batalkan penjualan #${taken.number}?` : 'Batalkan penjualan?'}
        description={`Barangnya kembali ke stok. Uangnya dibalik di buku kas, atau bonnya dikurangi bila ini bon. Tercatat di riwayat aktivitas.${voidDeadlineNotice}`}
        label="Alasan pembatalan"
        placeholder="Contoh: Pembeli batal, barang dikembalikan"
        submitLabel="Ya, batalkan"
        onSubmitReason={async (reason) => {
          if (!taken) return;
          try {
            await api.request('voidPosSale', { params: { storeId: store.storeId, orderId: taken.id }, body: { reason } });
          } catch (error) {
            // The device clock was wrong: show the server's words and refresh, so the button goes away.
            if (error instanceof ApiError && error.status === 409 && error.code === 'lewat_batas_waktu') list.reload();
            throw error;
          }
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

'use client';

import { formatRupiah } from '@bakulanku/shared';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Printer,
  ReceiptText,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { AdminTabs, type AdminTabItem } from '@/components/admin/tabs';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { DateStepperFilter } from '@/components/merchant/date-stepper';
import { PrinterStatusBar, ReceiptPrintActions, ThermalReceiptCard } from '@/components/merchant/thermal-receipt';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';

type SaleItem = ResponseOf<'listPosSales'>['items'][number];
type HistoryFilter = 'semua' | 'selesai' | 'dibatalkan';
type HistoryPageSize = 10 | 20 | 50 | 'semua';

const TEN_MINUTES_MS = 10 * 60 * 1000;

const PAGE_SIZE_OPTIONS: { value: HistoryPageSize; label: string }[] = [
  { value: 10, label: '10 / halaman' },
  { value: 20, label: '20 / halaman' },
  { value: 50, label: '50 / halaman' },
  { value: 'semua', label: 'Semua' },
];

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
const fullDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' });

const controlClass =
  'h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none';

function itemsSummary(sale: SaleItem): string {
  const items = sale.items.filter((i) => i.status === 'tersedia').map((i) => i.productName).join(', ');
  if (sale.buyerName && sale.buyerName !== 'Pembeli di lapak') {
    return `${sale.buyerName} · ${items}`;
  }
  return items;
}

function paidTimestamp(sale: SaleItem): string {
  return sale.history.find((h) => h.status === 'selesai')?.at ?? sale.createdAt;
}

function isWithinVoidWindow(paidAt: string): boolean {
  return Date.now() - new Date(paidAt).getTime() <= TEN_MINUTES_MS;
}

/** Hover/focus tooltip rendered with fixed positioning so table overflow never clips it. */
function IconTip({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  function show() {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.top - 6, right: Math.max(8, window.innerWidth - rect.right) });
  }

  return (
    <span
      ref={ref}
      onMouseEnter={show}
      onMouseLeave={() => setPos(null)}
      onFocus={show}
      onBlur={() => setPos(null)}
      className="inline-flex"
    >
      {children}
      {pos && (
        <span
          aria-hidden
          style={{ top: pos.top, right: pos.right }}
          className="pointer-events-none fixed z-50 -translate-y-full rounded-md bg-foreground px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-background shadow-md"
        >
          {label}
        </span>
      )}
    </span>
  );
}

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

  function SaleActions({ sale }: { sale: SaleItem }) {
    const isCompleted = sale.status === 'selesai';
    const voidAllowed = canVoid && isCompleted && isWithinVoidWindow(paidTimestamp(sale));
    const sizeClass = 'size-12';
    const cancelTip = voidAllowed
      ? 'Batalkan transaksi'
      : 'Batas pembatalan 10 menit sudah lewat';

    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <IconTip label="Cetak struk">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => openPreview(sale)}
            aria-label={`Lihat dan cetak struk #${sale.number}`}
            title="Cetak struk"
            className={cn(sizeClass, 'border border-border bg-card text-foreground hover:bg-surface')}
          >
            <Printer aria-hidden className="size-4 text-primary-strong" />
          </Button>
        </IconTip>
        {canVoid && isCompleted && (
          <IconTip label={cancelTip}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={!voidAllowed}
              onClick={() => setTaking(sale.id)}
              aria-label={`Batalkan transaksi #${sale.number}`}
              title={cancelTip}
              className={cn(
                sizeClass,
                'border border-border bg-card text-destructive hover:bg-surface disabled:text-muted-foreground',
              )}
            >
              <Ban aria-hidden className="size-4" />
            </Button>
          </IconTip>
        )}
      </div>
    );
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
    body = (
      <>
        {/* Tablet & desktop: same table layout as Pesanan */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left">
            <caption className="sr-only">Daftar histori transaksi kasir</caption>
            <thead className="border-b bg-surface">
              <tr>
                <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">No. struk</th>
                <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Jam</th>
                <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
                <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Status</th>
                <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Total</th>
                <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {visibleSales.map((sale) => {
                const cancelled = sale.status === 'dibatalkan';
                return (
                  <tr
                    key={sale.id}
                    onClick={() => openPreview(sale)}
                    className="cursor-pointer transition-colors hover:bg-surface/80"
                  >
                    <td className="px-4 py-3 text-sm font-extrabold tabular-nums text-foreground whitespace-nowrap">
                      #{sale.number}
                    </td>
                    <td className="px-4 py-3 text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                      {clock.format(new Date(sale.createdAt))}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-sm text-muted-foreground">
                      <span className="line-clamp-2 break-words">{itemsSummary(sale)}</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={cancelled ? 'warning' : 'success'}>{cancelled ? 'Dibatalkan' : 'Selesai'}</Badge>
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3 text-sm font-extrabold tabular-nums text-foreground whitespace-nowrap',
                        cancelled && 'text-muted-foreground line-through',
                      )}
                    >
                      {formatRupiah(sale.finalTotal ?? sale.estimatedTotal)}
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(event) => event.stopPropagation()}>
                      <SaleActions sale={sale} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Phone: two-line cards */}
        <ul className="divide-y md:hidden">
          {visibleSales.map((sale) => {
            const cancelled = sale.status === 'dibatalkan';
            return (
              <li key={sale.id} className="space-y-3 p-4">
                <button
                  type="button"
                  onClick={() => openPreview(sale)}
                  className="flex w-full cursor-pointer items-start justify-between gap-3 text-left"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-extrabold tabular-nums text-foreground">#{sale.number}</p>
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                        {clock.format(new Date(sale.createdAt))}
                      </span>
                      <Badge tone={cancelled ? 'warning' : 'success'}>
                        {cancelled ? 'Dibatalkan' : 'Selesai'}
                      </Badge>
                    </div>
                    <p className="line-clamp-2 break-words text-sm text-muted-foreground">{itemsSummary(sale)}</p>
                  </div>
                  <p
                    className={cn(
                      'shrink-0 text-base font-extrabold tabular-nums text-foreground',
                      cancelled && 'text-muted-foreground line-through',
                    )}
                  >
                    {formatRupiah(sale.finalTotal ?? sale.estimatedTotal)}
                  </p>
                </button>
                <div className="flex justify-end">
                  <SaleActions sale={sale} />
                </div>
              </li>
            );
          })}
        </ul>
      </>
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

      {/* Unified Table Card matching Pesanan */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:min-w-0 lg:flex-1">
            <div className="relative w-full sm:max-w-sm">
              <label htmlFor="pos-history-search" className="sr-only">Cari transaksi</label>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="pos-history-search"
                type="search"
                value={q}
                title="Cari transaksi (#struk atau nama barang)"
                onChange={(event) => { setQ(event.target.value); setPage(1); }}
                placeholder="Cari #struk atau barang…"
                className={cn(controlClass, 'pr-12 pl-10')}
              />
              {q && (
                <button
                  type="button"
                  onClick={() => { setQ(''); setPage(1); }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                >
                  <X aria-hidden className="size-4" />
                </button>
              )}
            </div>
            <DateStepperFilter
              value={date || list.data?.date || todayIsoDate()}
              onChange={(nextDate) => { setDate(nextDate); setPage(1); }}
              today={todayIsoDate()}
            />
          </div>

          <div className="max-w-full overflow-x-auto pb-1 lg:shrink-0 lg:pb-0">
            <AdminTabs
              ariaLabel="Filter status transaksi"
              value={statusFilter}
              onChange={(next) => { setStatusFilter(next); setPage(1); }}
              items={statusTabs}
            />
          </div>
        </div>

        {body}

        {list.data && totalItems > 0 && (
          <nav aria-label="Halaman histori transaksi" className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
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
      </div>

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

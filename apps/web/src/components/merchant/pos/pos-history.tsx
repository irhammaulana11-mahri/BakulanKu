'use client';

import { POS_VOID_WINDOW_HOURS, formatRupiah } from '@bakulanku/shared';
import { ChevronLeft, ChevronRight, Printer, ReceiptText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { PrinterStatusBar, ReceiptPrintActions, ThermalReceiptCard } from '@/components/merchant/thermal-receipt';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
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
  { value: 10, label: '10' },
  { value: 20, label: '20' },
  { value: 50, label: '50' },
  { value: 'semua', label: 'Semua' },
];

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
const fullDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' });
const VOID_WINDOW_MS = POS_VOID_WINDOW_HOURS * 60 * 60 * 1000;
const VOID_SOON_MS = 3 * 60 * 60 * 1000;

/** Whether a completed till sale is still within the void window. */
export function canTakeBack(sale: Pick<SaleItem, 'status' | 'createdAt'>, now = Date.now()): boolean {
  if (sale.status !== 'selesai') return false;
  const createdAtMs = new Date(sale.createdAt).getTime();
  return now - createdAtMs <= VOID_WINDOW_MS;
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
  const takenDeadline = taken ? new Date(new Date(taken.createdAt).getTime() + VOID_WINDOW_MS) : null;
  const remainingMs = takenDeadline ? takenDeadline.getTime() - Date.now() : 0;
  const voidDeadlineNotice =
    takenDeadline && remainingMs > 0 && remainingMs < VOID_SOON_MS
      ? ` Bisa dibatalkan sampai pukul ${clock.format(takenDeadline)}.`
      : '';
  const now = Date.now();

  let body;
  if (list.error) body = <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} />;
  else if (!list.data) body = <StatusBlock kind="loading" title="Memuat penjualan…" />;
  else if (sales.length === 0) body = <StatusBlock kind="empty" title="Belum ada penjualan" description="Penjualan dari Kasir pada tanggal ini akan muncul di sini." />;
  else if (filteredSales.length === 0) body = <StatusBlock kind="empty" title="Tidak ada transaksi yang cocok" description="Ubah kata kunci pencarian atau filter status." />;
  else {
    body = (
      <>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visibleSales.map((sale) => (
            <li key={sale.id} className="flex flex-col justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-extrabold text-foreground">#{sale.number}</p>
                    <span className="text-xs font-medium text-muted-foreground">{clock.format(new Date(sale.createdAt))}</span>
                    <Badge tone={sale.status === 'dibatalkan' ? 'warning' : 'success'}>
                      {sale.status === 'dibatalkan' ? 'Dibatalkan' : 'Selesai'}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground break-words">
                    {sale.items.filter((i) => i.status === 'tersedia').map((i) => i.productName).join(', ')}
                  </p>
                </div>
                <p className="shrink-0 text-base font-extrabold tabular-nums text-foreground">
                  {formatRupiah(sale.finalTotal ?? sale.estimatedTotal)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setPrintError('');
                    setPreviewSale(sale);
                  }}
                  className="flex-1 gap-1.5 border border-border bg-card text-foreground hover:bg-surface sm:flex-initial"
                >
                  <Printer aria-hidden className="size-4" />
                  Cetak struk
                </Button>
                {canVoid && sale.status === 'selesai' && (
                  canTakeBack(sale, now) ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setTaking(sale.id)}
                      className="flex-1 border border-border bg-card text-destructive hover:bg-surface sm:flex-initial"
                    >
                      Batalkan transaksi
                    </Button>
                  ) : (
                    <p className="w-full text-xs leading-relaxed text-muted-foreground">
                      Sudah lewat {POS_VOID_WINDOW_HOURS} jam, tidak bisa dibatalkan lagi. Untuk koreksi, catat di buku kas.
                    </p>
                  )
                )}
              </div>
            </li>
          ))}
        </ul>

        {totalPages > 1 && (
          <nav aria-label="Halaman histori transaksi" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 shadow-card">
            <Button
              type="button"
              variant="outline"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Sebelumnya
            </Button>
            <span className="text-xs font-bold tabular-nums text-muted-foreground">
              Halaman {currentPage} dari {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
            >
              Berikutnya
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </nav>
        )}
      </>
    );
  }

  const content = (
    <div className="space-y-4">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="space-y-4 rounded-2xl border bg-card p-4 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-primary-strong">
              <ReceiptText className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold text-muted-foreground">
                Total penjualan kasir {list.data ? `· ${completedCount} transaksi selesai` : ''}
              </p>
              <p className="text-xl font-extrabold tabular-nums text-foreground">
                {list.data ? formatRupiah(list.data.total) : '—'}
              </p>
            </div>
          </div>

          <div className="inline-flex self-start rounded-xl border border-border bg-surface/60 p-0.5 sm:self-auto" role="radiogroup" aria-label="Filter status transaksi">
            {([
              { value: 'semua', label: 'Semua' },
              { value: 'selesai', label: 'Selesai' },
              { value: 'dibatalkan', label: 'Dibatalkan' },
            ] as const).map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => { setStatusFilter(opt.value); setPage(1); }}
                  className={cn(
                    'min-h-12 cursor-pointer rounded-lg px-3 text-xs font-bold transition-colors',
                    active ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t pt-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-7 md:col-span-8">
            <TextField
              subtle
              label="Cari transaksi"
              type="search"
              placeholder="Nomor struk (#1007) atau nama barang…"
              value={q}
              onChange={(event) => { setQ(event.target.value); setPage(1); }}
            />
          </div>
          <div className="sm:col-span-5 md:col-span-4">
            <TextField
              subtle
              label="Tanggal"
              type="date"
              value={date || list.data?.date || ''}
              onChange={(event) => { setDate(event.target.value); setPage(1); }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span className="tabular-nums">
            {totalItems === 0
              ? '0 transaksi'
              : `Menampilkan ${startIndex + 1}–${Math.min(startIndex + perPage, totalItems)} dari ${totalItems} transaksi`}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold">Tampilkan:</span>
            <div className="inline-flex rounded-xl border border-border bg-surface/60 p-0.5" role="radiogroup" aria-label="Jumlah transaksi per halaman">
              {PAGE_SIZE_OPTIONS.map((option) => {
                const active = pageSize === option.value;
                return (
                  <button
                    key={String(option.value)}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => { setPageSize(option.value); setPage(1); }}
                    className={cn(
                      'min-h-12 min-w-12 cursor-pointer rounded-lg px-2.5 text-xs font-bold transition-colors',
                      active ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {body}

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
            if (error instanceof ApiError && error.status === 409 && error.code === 'lewat_batas_waktu') {
              list.reload();
            }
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

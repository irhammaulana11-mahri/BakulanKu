'use client';

import { canUse, formatStock, parseStock } from '@bakulanku/shared';
import { AlertTriangle, Download, Package, PackageSearch, Printer, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { DateStepperFilter } from '@/components/merchant/date-stepper';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { todayIsoDate } from '@/lib/merchant/cash';
import { downloadStockExcel } from '@/lib/merchant/cash-export';
import { formatReportRange } from '@/lib/merchant/cash-report';
import { useLoad } from '@/lib/use-load';

type StockReportItem = ResponseOf<'getStockReport'>['items'][number];

function formatStockNumber(value: string, signed = false): string {
  const thousandths = parseStock(value);
  const formatted = formatStock(thousandths).replace('.', ',');
  if (signed && thousandths > 0n) return `+${formatted}`;
  return formatted;
}

function monthBounds(month: string, today: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  const from = `${month}-01`;
  const monthEnd = `${month}-${String(lastDay).padStart(2, '0')}`;
  return { from, to: monthEnd > today ? today : monthEnd };
}

function StockReportCard({ item }: { item: StockReportItem }) {
  const isNegative = parseStock(item.closing) < 0n;
  const cells = [
    { label: 'Stok awal', value: formatStockNumber(item.opening), negative: false },
    { label: 'Masuk', value: formatStockNumber(item.received), negative: false },
    { label: 'Keluar', value: formatStockNumber(item.sold), negative: false },
    { label: 'Rusak', value: formatStockNumber(item.damaged), negative: false },
    { label: 'Penyesuaian', value: formatStockNumber(item.adjustment, true), negative: false },
    { label: 'Stok akhir', value: formatStockNumber(item.closing), negative: isNegative },
  ];

  return (
    <li className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-foreground break-words">{item.name}</p>
          <p className="text-xs text-muted-foreground">Satuan dasar: {item.unit}</p>
        </div>
        {isNegative && (
          <Badge tone="warning" className="shrink-0">
            Minus
          </Badge>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-2.5">
        {cells.map((cell) => (
          <div key={cell.label} className="rounded-xl border bg-surface/60 px-3 py-2">
            <dt className="text-[11px] font-semibold text-muted-foreground">{cell.label}</dt>
            <dd className={`mt-0.5 text-sm font-bold tabular-nums ${cell.negative ? 'text-destructive' : 'text-foreground'}`}>
              {cell.value} {item.unit}
            </dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

function StockReportTable({ items, forPrint = false }: { items: StockReportItem[]; forPrint?: boolean }) {
  return (
    <div className={forPrint ? undefined : 'overflow-x-auto'}>
      <table className={forPrint ? 'w-full text-left text-xs' : 'w-full text-left'}>
        <caption className="sr-only">Laporan keluar masuk barang per produk</caption>
        <thead className="border-b bg-surface print:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Produk</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Stok awal</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Masuk</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Keluar</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Rusak</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Penyesuaian</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Stok akhir</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {items.map((item) => {
            const isNegative = parseStock(item.closing) < 0n;
            return (
              <tr key={item.productId} className="break-inside-avoid transition-colors hover:bg-surface/80">
                <td className="px-4 py-3">
                  <span className="font-bold text-foreground">{item.name}</span>
                  <span className="ml-2 text-xs font-medium text-muted-foreground">({item.unit})</span>
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap print:text-xs">
                  {formatStockNumber(item.opening)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap text-success-strong print:text-xs">
                  {formatStockNumber(item.received)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap print:text-xs">
                  {formatStockNumber(item.sold)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap print:text-xs">
                  {formatStockNumber(item.damaged)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap print:text-xs">
                  {formatStockNumber(item.adjustment, true)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-bold tabular-nums whitespace-nowrap print:text-xs">
                  <span className="inline-flex items-center justify-end gap-2">
                    <span className={isNegative ? 'text-destructive' : 'text-foreground'}>
                      {formatStockNumber(item.closing)}
                    </span>
                    {isNegative && <Badge tone="warning">Minus</Badge>}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function StockReportScreen() {
  const { store } = useMerchantStore();
  const wide = useWide();

  const allowed = store.permissions.includes('stok.lihat');
  const inPlan = canUse('stock_report', storePlan(store));
  const canExport = canUse('excel_export', storePlan(store));
  const enabled = allowed && inPlan;

  const today = useMemo(() => todayIsoDate(), []);
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [date, setDate] = useState('');
  const [search, setSearch] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string>();

  const { from, to } = useMemo(() => {
    if (date) return { from: date, to: date };
    return monthBounds(month, today);
  }, [date, month, today]);

  const report = useLoad(
    (signal) => api.request('getStockReport', { params: { storeId: store.storeId }, query: { from, to }, signal }),
    enabled ? `${store.storeId}:${from}:${to}` : null,
  );

  const items = useMemo(() => report.data?.items ?? [], [report.data?.items]);
  const zeroOrNegativeCount = useMemo(
    () => items.filter((item) => parseStock(item.closing) <= 0n).length,
    [items],
  );
  const filteredItems = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => item.name.toLowerCase().includes(needle));
  }, [items, search]);

  const paged = useClientPagination(filteredItems, 25);
  const rangeLabel = formatReportRange(report.data?.from ?? from, report.data?.to ?? to);

  async function handleExport() {
    setExportBusy(true);
    setExportError(undefined);
    setExportError(await downloadStockExcel(store.storeId, { from: report.data?.from ?? from, to: report.data?.to ?? to }));
    setExportBusy(false);
  }

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-6 print:pb-0">
      <div className="print:hidden">
        <PageHeader
          icon={PackageSearch}
          title="Laporan keluar masuk barang"
          subtitle={`Pergerakan stok satuan dasar di ${store.name} · ${rangeLabel}.`}
          action={enabled && canExport ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                loading={exportBusy}
                onClick={handleExport}
                className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
              >
                {!exportBusy && <Download aria-hidden className="size-4 text-primary-strong" />}
                Unduh Excel
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => window.print()}
                className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
              >
                <Printer aria-hidden className="size-4 text-primary-strong" />
                Cetak
              </Button>
            </div>
          ) : undefined}
        />
      </div>

      {!allowed ? (
        <StatusBlock
          kind="empty"
          title="Akses laporan dibatasi"
          description="Anda belum punya izin melihat laporan keluar masuk barang. Hubungi pemilik lapak."
        />
      ) : !inPlan ? (
        <UpgradeHint feature="stock_report" title="Laporan keluar masuk barang ada di paket Pedagang">
          Pantau stok awal, masuk, keluar, rusak, penyesuaian, dan stok akhir per periode.
        </UpgradeHint>
      ) : (
        <>
          <FormError message={exportError ?? ''} />

          {report.data && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:hidden">
              <AdminStatCard
                icon={Package}
                label="Produk bergerak"
                value={items.length}
                hint={rangeLabel}
                tone="primary"
              />
              <AdminStatCard
                icon={AlertTriangle}
                label="Stok akhir 0 atau minus"
                value={zeroOrNegativeCount}
                hint="Perlu dicek atau kulakan lagi"
                tone={zeroOrNegativeCount > 0 ? 'warning' : 'success'}
              />
            </div>
          )}

          {!canExport && (
            <div className="print:hidden">
              <UpgradeHint feature="excel_export" title="Unduh ke Excel atau cetak">
                Simpan laporan ini sebagai berkas Excel atau cetak.
              </UpgradeHint>
            </div>
          )}

          <div className="hidden border-b pb-3 print:block">
            <h1 className="text-xl font-extrabold text-foreground">Laporan keluar masuk barang</h1>
            {store.name ? <p className="mt-0.5 text-sm font-semibold text-foreground">{store.name}</p> : null}
            <p className="mt-0.5 text-xs text-muted-foreground">Periode: {rangeLabel}</p>
          </div>

          <section aria-label="Rincian laporan stok per produk" className="overflow-hidden rounded-2xl border bg-card shadow-card print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
            <div className="flex flex-col gap-3 border-b bg-card p-4 lg:flex-row lg:items-center lg:justify-between print:hidden">
              <div className="relative w-full sm:max-w-sm">
                <label htmlFor="stock-report-search" className="sr-only">Cari nama produk</label>
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="stock-report-search"
                  type="search"
                  autoComplete="off"
                  title="Cari nama produk"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    paged.setPage(1);
                  }}
                  placeholder="Cari nama produk…"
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

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:shrink-0">
                <DateStepperFilter
                  allowClear
                  emptyLabel="Semua tanggal"
                  today={today}
                  value={date}
                  onChange={(nextDate) => {
                    setDate(nextDate);
                    paged.setPage(1);
                  }}
                />
                <div className="w-full sm:w-auto">
                  <label htmlFor="stock-report-month" className="sr-only">Filter bulan</label>
                  <input
                    id="stock-report-month"
                    type="month"
                    title="Filter bulan laporan"
                    value={month}
                    max={today.slice(0, 7)}
                    onChange={(event) => {
                      setMonth(event.target.value || today.slice(0, 7));
                      setDate('');
                      paged.setPage(1);
                    }}
                    className="h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none sm:w-auto"
                  />
                </div>
              </div>
            </div>

            {report.error ? (
              <div className="p-4">
                <ErrorBlock error={report.error} onRetry={report.reload} retrying={report.loading} />
              </div>
            ) : !report.data || report.loading ? (
              <div className="p-4">
                <StatusBlock kind="loading" title="Menyusun laporan…" />
              </div>
            ) : items.length === 0 ? (
              <div className="p-5">
                <StatusBlock
                  kind="empty"
                  title="Belum ada barang yang bergerak pada periode ini"
                  description="Barang yang memiliki stok awal atau pergerakan pada periode ini akan tampil di sini."
                />
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-5">
                <StatusBlock
                  kind="empty"
                  title="Produk tidak ditemukan"
                  description="Coba ubah kata kunci pencarian nama produk Anda."
                />
              </div>
            ) : (
              <>
                <div className="print:hidden">
                  {wide ? (
                    <StockReportTable items={paged.pageItems} />
                  ) : (
                    <ul className="divide-y">
                      {paged.pageItems.map((item) => (
                        <StockReportCard key={item.productId} item={item} />
                      ))}
                    </ul>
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

                <div className="hidden print:block">
                  <StockReportTable items={items} forPrint />
                </div>
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}

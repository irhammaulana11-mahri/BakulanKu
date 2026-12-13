'use client';

import { canUse, formatStock, parseStock } from '@bakulanku/shared';
import { AlertTriangle, Download, Package, PackageSearch, Printer, Search } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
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
import { formatReportRange, periodRange, REPORT_PERIODS, type ReportPeriod } from '@/lib/merchant/cash-report';
import { useLoad } from '@/lib/use-load';

type StockReportItem = ResponseOf<'getStockReport'>['items'][number];

const MAX_REPORT_DAYS = 366;

function formatStockNumber(value: string, signed = false): string {
  const thousandths = parseStock(value);
  const formatted = formatStock(thousandths).replace('.', ',');
  if (signed && thousandths > 0n) return `+${formatted}`;
  return formatted;
}

function rangeDayCount(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const startMs = Date.UTC(fy!, fm! - 1, fd!);
  const endMs = Date.UTC(ty!, tm! - 1, td!);
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

function validateRange(from: string, to: string): string {
  if (!from || !to) return 'Pilih tanggal awal dan tanggal akhir.';
  if (from > to) return 'Tanggal awal harus sebelum atau sama dengan tanggal akhir.';
  if (rangeDayCount(from, to) > MAX_REPORT_DAYS) return `Periode paling lama ${MAX_REPORT_DAYS} hari.`;
  return '';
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
          <div
            key={cell.label}
            className="rounded-xl border bg-surface/60 px-3 py-2"
          >
            <dt className="text-[11px] font-semibold text-muted-foreground">{cell.label}</dt>
            <dd
              className={`mt-0.5 text-sm font-bold tabular-nums ${
                cell.negative ? 'text-destructive' : 'text-foreground'
              }`}
            >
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
            <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Produk
            </th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Stok awal
            </th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Masuk
            </th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Keluar
            </th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Rusak
            </th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Penyesuaian
            </th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Stok akhir
            </th>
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

function StockExportActions({ from, to }: { from: string; to: string }) {
  const { store } = useMerchantStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (!canUse('excel_export', storePlan(store))) {
    return (
      <div className="print:hidden">
        <UpgradeHint feature="excel_export" title="Unduh ke Excel atau cetak">
          Simpan laporan ini sebagai berkas Excel atau cetak.
        </UpgradeHint>
      </div>
    );
  }

  async function save() {
    setBusy(true);
    setError(undefined);
    setError(await downloadStockExcel(store.storeId, { from, to }));
    setBusy(false);
  }

  return (
    <div className="space-y-2 rounded-2xl border bg-card p-4 shadow-card sm:p-5 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold">Ekspor &amp; cetak laporan</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Simpan laporan periode ini sebagai berkas Excel atau cetak ke kertas A4.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            loading={busy}
            onClick={save}
            className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
          >
            <Download aria-hidden className="size-4" />
            Unduh Excel
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => window.print()}
            className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
          >
            <Printer aria-hidden className="size-4" />
            Cetak
          </Button>
        </div>
      </div>
      <FormError message={error ?? ''} />
    </div>
  );
}

export function StockReportScreen() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const fromId = useId();
  const toId = useId();
  const searchId = useId();

  const allowed = store.permissions.includes('stok.lihat');
  const inPlan = canUse('stock_report', storePlan(store));
  const enabled = allowed && inPlan;

  const today = useMemo(() => todayIsoDate(), []);
  const initialRange = useMemo(() => periodRange('bulan_ini', today), [today]);

  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [search, setSearch] = useState('');

  const rangeError = validateRange(from, to);
  const activePreset = useMemo<ReportPeriod | ''>(() => {
    for (const preset of REPORT_PERIODS) {
      const range = periodRange(preset.value, today);
      if (range.from === from && range.to === to) return preset.value;
    }
    return '';
  }, [from, to, today]);

  const report = useLoad(
    (signal) => api.request('getStockReport', { params: { storeId: store.storeId }, query: { from, to }, signal }),
    enabled && !rangeError ? `${store.storeId}:${from}:${to}` : null,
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

  const periodTabs = REPORT_PERIODS.map((p) => ({ id: p.value, label: p.label }));

  function handlePresetChange(next: ReportPeriod | '') {
    if (!next) return;
    const range = periodRange(next, today);
    setFrom(range.from);
    setTo(range.to);
    paged.setPage(1);
  }

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-6 print:pb-0">
      <PageHeader
        icon={PackageSearch}
        title="Laporan keluar masuk barang"
        subtitle={`Pergerakan stok satuan dasar di ${store.name}.`}
      />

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
          <section aria-label="Filter periode dan pencarian" className="space-y-4 rounded-2xl border bg-card p-4 shadow-card sm:p-5 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AdminTabs<ReportPeriod | ''>
                ariaLabel="Pintasan periode laporan stok"
                value={activePreset}
                onChange={handlePresetChange}
                items={periodTabs}
              />
              {report.data && (
                <p className="text-xs font-medium text-muted-foreground sm:text-sm">
                  Periode: {formatReportRange(report.data.from, report.data.to)}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="flex flex-col gap-1.5 lg:col-span-3">
                <label htmlFor={fromId} className="text-sm font-semibold text-foreground">
                  Dari tanggal
                </label>
                <input
                  id={fromId}
                  type="date"
                  value={from}
                  max={today}
                  onChange={(event) => {
                    setFrom(event.target.value);
                    paged.setPage(1);
                  }}
                  className="min-h-12 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
                />
              </div>

              <div className="flex flex-col gap-1.5 lg:col-span-3">
                <label htmlFor={toId} className="text-sm font-semibold text-foreground">
                  Sampai tanggal
                </label>
                <input
                  id={toId}
                  type="date"
                  value={to}
                  max={today}
                  onChange={(event) => {
                    setTo(event.target.value);
                    paged.setPage(1);
                  }}
                  className="min-h-12 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
                />
              </div>

              <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-6">
                <label htmlFor={searchId} className="text-sm font-semibold text-foreground">
                  Cari nama produk
                </label>
                <div className="relative">
                  <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id={searchId}
                    type="search"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      paged.setPage(1);
                    }}
                    placeholder="Cari nama produk…"
                    className="min-h-12 w-full rounded-lg border border-border bg-card pr-3 pl-10 text-base text-foreground placeholder:text-muted-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
                  />
                </div>
              </div>
            </div>

            {rangeError ? <FormError message={rangeError} /> : null}
          </section>

          {!rangeError && report.error ? (
            <ErrorBlock error={report.error} onRetry={report.reload} retrying={report.loading} />
          ) : !rangeError && (!report.data || report.loading) ? (
            <StatusBlock kind="loading" title="Menyusun laporan…" />
          ) : !rangeError && report.data ? (
            <div className="space-y-5">
              <div className="hidden border-b pb-3 print:block">
                <h1 className="text-xl font-extrabold text-foreground">Laporan keluar masuk barang</h1>
                {store.name ? <p className="mt-0.5 text-sm font-semibold text-foreground">{store.name}</p> : null}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Periode: {formatReportRange(report.data.from, report.data.to)}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:hidden">
                <AdminStatCard
                  icon={Package}
                  label="Produk bergerak"
                  value={items.length}
                  hint={formatReportRange(report.data.from, report.data.to)}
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

              <StockExportActions from={report.data.from} to={report.data.to} />

              {items.length === 0 ? (
                <StatusBlock
                  kind="empty"
                  title="Belum ada barang yang bergerak pada periode ini"
                  description="Barang yang memiliki stok awal atau pergerakan pada periode ini akan tampil di sini."
                />
              ) : filteredItems.length === 0 ? (
                <StatusBlock
                  kind="empty"
                  title="Produk tidak ditemukan"
                  description="Coba ubah kata kunci pencarian nama produk Anda."
                />
              ) : (
                <section aria-labelledby="daftar-laporan-stok" className="overflow-hidden rounded-2xl border bg-card shadow-card print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
                  <div className="border-b bg-card px-5 py-4 print:hidden">
                    <h2 id="daftar-laporan-stok" className="text-base font-extrabold">
                      Rincian Per Produk
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Semua angka dalam satuan dasar masing-masing produk.
                    </p>
                  </div>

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
                </section>
              )}
            </div>
          ) : null}
        </>
      )}
    </main>
  );
}

'use client';

import { canUse, parseStock } from '@bakulanku/shared';
import { Download, PackageSearch, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { todayIsoDate } from '@/lib/merchant/cash';
import { downloadStockExcel } from '@/lib/merchant/cash-export';
import { formatReportRange } from '@/lib/merchant/cash-report';
import { useLoad } from '@/lib/use-load';
import { monthBounds } from './stock-report-shared';
import { StockReportSummary } from './stock-report-summary';
import { StockReportToolbar } from './stock-report-toolbar';
import { StockReportCard } from './stock-report-card';
import { StockReportTable } from './stock-report-table';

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
            <StockReportSummary count={items.length} zeroOrNegativeCount={zeroOrNegativeCount} rangeLabel={rangeLabel} />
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
            <StockReportToolbar
              search={search} onSearchChange={(value) => { setSearch(value); paged.setPage(1); }}
              date={date} onDateChange={(value) => { setDate(value); paged.setPage(1); }}
              month={month} onMonthChange={(value) => { setMonth(value); setDate(''); paged.setPage(1); }}
              today={today}
            />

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

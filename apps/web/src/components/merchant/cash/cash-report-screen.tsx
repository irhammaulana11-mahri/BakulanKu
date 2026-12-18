'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  CreditCard,
  Download,
  Receipt,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { CASH_CHANNEL_LABELS, expenseCategoryLabel, formatCashDate, todayIsoDate } from '@/lib/merchant/cash';
import { downloadCashExcel } from '@/lib/merchant/cash-export';
import { formatReportRange, periodRange, REPORT_PERIODS, type ReportPeriod } from '@/lib/merchant/cash-report';
import { useLoad } from '@/lib/use-load';
import { AllStallsReport } from './all-stalls-report';
import { DailyCashFlowChart, ProportionRow } from './cash-report-charts';
import { CashSubnav } from './cash-subnav';

type CashReportData = ResponseOf<'getCashReport'>;

function ReportBody({ data }: { data: CashReportData }) {
  const { store } = useMerchantStore();
  const wide = useWide();
  const daysDesc = [...data.days].reverse();
  const pagedDays = useClientPagination(daysDesc, 10);
  const canExport = canUse('excel_export', storePlan(store));

  if (data.days.length === 0) {
    return (
      <StatusBlock
        kind="empty"
        title="Belum ada uang masuk atau keluar"
        description="Tidak ada catatan kas pada periode ini."
      />
    );
  }

  return (
    <div className="space-y-5">
      <DailyCashFlowChart days={data.days} />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: Per Day Table/List */}
        <section aria-labelledby="per-hari" className="overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-7">
          <div className="border-b bg-card px-5 py-4">
            <h2 id="per-hari" className="text-base font-extrabold">Rincian Per Hari</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Pergerakan uang masuk dan keluar harian.</p>
          </div>

          {wide ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <caption className="sr-only">Laporan kas per hari</caption>
                <thead className="border-b bg-surface">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Tanggal</th>
                    <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Uang masuk</th>
                    <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Uang keluar</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pagedDays.pageItems.map((day) => (
                    <tr key={day.date} className="transition-colors hover:bg-surface/80">
                      <td className="px-4 py-3 text-sm font-semibold">{formatCashDate(day.date)}</td>
                      <td className="px-4 py-3 text-right text-sm font-bold tabular-nums text-success-strong whitespace-nowrap">
                        +{formatRupiah(day.moneyIn)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-bold tabular-nums text-primary-strong whitespace-nowrap">
                        -{formatRupiah(day.moneyOut)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="divide-y">
              {pagedDays.pageItems.map((day) => (
                <li key={day.date} className="flex items-center justify-between gap-3 p-4">
                  <span className="font-semibold">{formatCashDate(day.date)}</span>
                  <span className="text-right text-sm tabular-nums">
                    <span className="block font-bold text-success-strong">Masuk {formatRupiah(day.moneyIn)}</span>
                    <span className="block font-bold text-primary-strong">Keluar {formatRupiah(day.moneyOut)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <TablePagination
            embedded
            page={pagedDays.page}
            pageSize={pagedDays.pageSize}
            totalPages={pagedDays.totalPages}
            totalItems={pagedDays.totalItems}
            startIndex={pagedDays.startIndex}
            endIndex={pagedDays.endIndex}
            onPageChange={pagedDays.setPage}
            onPageSizeChange={pagedDays.setPageSize}
          />
        </section>

        {/* Right: Breakdown */}
        <div className="space-y-5 lg:col-span-5">
          {data.inByChannel.length > 0 && (
            <section aria-labelledby="per-cara" className="rounded-2xl border bg-card p-5 shadow-card">
              <div className="mb-3 flex items-center gap-2 border-b pb-3">
                <CreditCard aria-hidden className="size-4 text-primary-strong" />
                <h2 id="per-cara" className="text-base font-extrabold">Uang masuk menurut cara bayar</h2>
              </div>
              <ul className="divide-y">
                {data.inByChannel.map((row) => (
                  <ProportionRow
                    key={row.channel ?? 'lain'}
                    label={row.channel ? CASH_CHANNEL_LABELS[row.channel] : 'Lainnya'}
                    amount={row.amount}
                    total={data.moneyIn}
                    barClassName="bg-success"
                  />
                ))}
              </ul>
            </section>
          )}

          {data.outByCategory.length > 0 && (
            <section aria-labelledby="per-jenis" className="rounded-2xl border bg-card p-5 shadow-card">
              <div className="mb-3 flex items-center gap-2 border-b pb-3">
                <Receipt aria-hidden className="size-4 text-primary-strong" />
                <h2 id="per-jenis" className="text-base font-extrabold">Uang keluar menurut jenis</h2>
              </div>
              <ul className="divide-y">
                {data.outByCategory.map((row) => (
                  <ProportionRow
                    key={row.category}
                    label={expenseCategoryLabel(row.category)}
                    amount={row.amount}
                    total={data.moneyOut}
                    barClassName="bg-primary"
                  />
                ))}
              </ul>
            </section>
          )}

          {!canExport && (
            <UpgradeHint feature="excel_export" title="Unduh ke Excel">
              Simpan laporan ini sebagai berkas Excel.
            </UpgradeHint>
          )}
        </div>
      </div>
    </div>
  );
}

export function CashReportScreen() {
  const { store } = useMerchantStore();
  const [period, setPeriod] = useState<ReportPeriod>('bulan_ini');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const allowed = store.permissions.includes('kas.lihat_laporan');
  const canExport = canUse('excel_export', storePlan(store));

  const { from, to } = periodRange(period, todayIsoDate());
  const report = useLoad(
    (signal) => api.request('getCashReport', { params: { storeId: store.storeId }, query: { from, to }, signal }),
    `${store.storeId}:${from}:${to}`,
  );
  const data = report.data;
  const rangeLabel = data ? formatReportRange(data.from, data.to) : formatReportRange(from, to);

  const periodTabs = REPORT_PERIODS.map((p) => ({ id: p.value, label: p.label }));

  async function handleExport() {
    setExportBusy(true);
    setExportError(undefined);
    setExportError(await downloadCashExcel(store.storeId, { from: data?.from ?? from, to: data?.to ?? to }));
    setExportBusy(false);
  }

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-4">
      <PageHeader
        title="Laporan kas"
        subtitle={`Rekap uang masuk dan keluar ${store.name} · ${rangeLabel}.`}
        action={allowed && canExport ? (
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
        ) : undefined}
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Akses laporan dibatasi" description="Anda belum punya izin melihat laporan kas. Hubungi pemilik lapak." />
      ) : (
        <>
          <FormError message={exportError ?? ''} />

          {data && (
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <AdminStatCard icon={ArrowDownLeft} label="Uang masuk" value={formatRupiah(data.moneyIn)} hint={rangeLabel} tone="success" />
              <AdminStatCard icon={ArrowUpRight} label="Uang keluar" value={formatRupiah(data.moneyOut)} hint="Termasuk pengeluaran" tone="warning" />
              <AdminStatCard icon={Wallet} label="Selisih bersih" value={formatRupiah(data.net)} hint="Masuk dikurangi keluar" tone="primary" />
              <AdminStatCard icon={CalendarDays} label="Hari tercatat" value={data.days.length} hint="Hari dengan transaksi" tone="neutral" />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <CashSubnav current="laporan" />
            <AdminTabs
              ariaLabel="Periode laporan kas"
              value={period}
              onChange={setPeriod}
              items={periodTabs}
            />
          </div>

          <AllStallsReport from={data?.from ?? from} to={data?.to ?? to} />

          {report.error ? (
            <ErrorBlock error={report.error} onRetry={report.reload} retrying={report.loading} />
          ) : !data || report.loading ? (
            <StatusBlock kind="loading" title="Menyusun laporan…" />
          ) : (
            <ReportBody key={`${period}:${data.from}`} data={data} />
          )}
        </>
      )}
    </main>
  );
}

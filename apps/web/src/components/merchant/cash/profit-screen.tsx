'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import {
  ArrowDownLeft,
  Calculator,
  Package,
  Receipt,
  TrendingUp,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { expenseCategoryLabel, todayIsoDate } from '@/lib/merchant/cash';
import { formatReportRange, periodRange, REPORT_PERIODS, type ReportPeriod } from '@/lib/merchant/cash-report';
import { useLoad } from '@/lib/use-load';
import { ProfitCompositionChart, ProportionRow, TopProductsProfitChart } from './cash-report-charts';
import { CashSubnav } from './cash-subnav';

type ProfitData = ResponseOf<'getProfitReport'>;

function ProfitReportBody({ data }: { data: ProfitData }) {
  const products = data.products;
  const wide = useWide();
  const pagedProducts = useClientPagination(products, 10);

  return (
    <div className="space-y-5">
      {!data.complete && (
        <div role="note" className="flex gap-3 rounded-2xl border border-primary/30 bg-primary-soft p-4 text-primary-strong">
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p className="text-sm leading-relaxed">
            Laporan belum lengkap. {data.linesWithoutCost} barang terjual senilai {formatRupiah(data.salesWithoutCost)} belum diketahui modalnya
            (stoknya kosong atau stoknya tidak dicatat), jadi tidak ikut dihitung di untung rugi. Catat kulakannya agar modalnya terhitung.
          </p>
        </div>
      )}

      <ProfitCompositionChart
        sales={data.salesWithCost}
        costOfGoods={data.costOfGoods}
        operatingExpenses={data.operatingExpenses}
        profit={data.profit}
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: Calculation & Expense Breakdown */}
        <div className="space-y-5 lg:col-span-5">
          <section aria-labelledby="rincian-hitung" className="rounded-2xl border bg-card p-5 shadow-card">
            <div className="mb-3 flex items-center gap-2 border-b pb-3">
              <Calculator aria-hidden className="size-4 text-primary-strong" />
              <h2 id="rincian-hitung" className="text-base font-extrabold">Rincian Perhitungan</h2>
            </div>
            <dl className="divide-y text-sm">
              <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">Penjualan (modal diketahui)</dt>
                <dd className="font-bold tabular-nums">{formatRupiah(data.salesWithCost)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">Modal barang terjual</dt>
                <dd className="font-bold tabular-nums">−{formatRupiah(data.costOfGoods)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="font-semibold text-foreground">Untung kotor</dt>
                <dd className="font-extrabold tabular-nums">{formatRupiah(data.grossProfit)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">Biaya (selain kulakan)</dt>
                <dd className="font-bold tabular-nums">−{formatRupiah(data.operatingExpenses)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 pt-3">
                <dt className="font-extrabold text-foreground">Untung rugi bersih</dt>
                <dd className={data.profit < 0 ? 'text-base font-extrabold tabular-nums text-primary-strong' : 'text-base font-extrabold tabular-nums text-success-strong'}>
                  {formatRupiah(data.profit)}
                </dd>
              </div>
            </dl>
            <p className="mt-4 rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
              Kulakan tidak dihitung sebagai biaya. Uangnya sudah keluar, tetapi barangnya masih jadi stok. Modalnya masuk ke laporan ini saat barangnya terjual.
            </p>
          </section>

          {data.expensesByCategory.length > 0 && (
            <section aria-labelledby="biaya" className="rounded-2xl border bg-card p-5 shadow-card">
              <div className="mb-3 flex items-center gap-2 border-b pb-3">
                <Receipt aria-hidden className="size-4 text-primary-strong" />
                <h2 id="biaya" className="text-base font-extrabold">Biaya menurut jenis</h2>
              </div>
              <ul className="divide-y">
                {data.expensesByCategory.map((row) => (
                  <ProportionRow
                    key={row.category}
                    label={expenseCategoryLabel(row.category)}
                    amount={row.amount}
                    total={data.operatingExpenses}
                    barClassName="bg-primary"
                  />
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Right: Top Profit Chart & Profit Per Product */}
        <div className="space-y-5 lg:col-span-7">
          {products.length > 0 && <TopProductsProfitChart products={products} />}

          <section aria-labelledby="barang" className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex items-center gap-2 border-b bg-card px-5 py-4">
            <Package aria-hidden className="size-4 text-primary-strong" />
            <div>
              <h2 id="barang" className="text-base font-extrabold">Untung tiap barang</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Paling banyak 20 barang dengan untung terbesar yang modalnya diketahui.
              </p>
            </div>
          </div>

          {products.length === 0 ? (
            <div className="p-4">
              <StatusBlock
                kind="empty"
                title="Belum ada data untung per barang"
                description="Catat kulakan dan transaksi penjualan untuk melihat perbandingan untung per barang."
              />
            </div>
          ) : (
            <>
              {wide ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <caption className="sr-only">Untung tiap barang</caption>
                    <thead className="border-b bg-surface">
                      <tr>
                        <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
                        <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Penjualan</th>
                        <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Modal</th>
                        <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Untung</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {pagedProducts.pageItems.map((row) => (
                        <tr key={row.productName} className="transition-colors hover:bg-surface/80">
                          <td className="px-4 py-3 text-sm font-bold">{row.productName}</td>
                          <td className="px-4 py-3 text-right text-sm tabular-nums whitespace-nowrap">{formatRupiah(row.sales)}</td>
                          <td className="px-4 py-3 text-right text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                            {formatRupiah(row.costOfGoods)}
                          </td>
                          <td className={row.profit < 0 ? 'px-4 py-3 text-right text-sm font-extrabold tabular-nums text-primary-strong whitespace-nowrap' : 'px-4 py-3 text-right text-sm font-extrabold tabular-nums text-success-strong whitespace-nowrap'}>
                            {formatRupiah(row.profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="divide-y">
                  {pagedProducts.pageItems.map((row) => (
                    <li key={row.productName} className="flex items-start justify-between gap-3 p-4">
                      <span>
                        <span className="block font-bold">{row.productName}</span>
                        <span className="block text-xs text-muted-foreground">
                          Jual {formatRupiah(row.sales)} · modal {formatRupiah(row.costOfGoods)}
                        </span>
                      </span>
                      <span className={row.profit < 0 ? 'font-extrabold tabular-nums text-primary-strong' : 'font-extrabold tabular-nums text-success-strong'}>
                        {formatRupiah(row.profit)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <TablePagination
                embedded
                page={pagedProducts.page}
                pageSize={pagedProducts.pageSize}
                totalPages={pagedProducts.totalPages}
                totalItems={pagedProducts.totalItems}
                startIndex={pagedProducts.startIndex}
                endIndex={pagedProducts.endIndex}
                onPageChange={pagedProducts.setPage}
                onPageSizeChange={pagedProducts.setPageSize}
              />
            </>
          )}
          </section>
        </div>
      </div>
    </div>
  );
}

export function ProfitScreen() {
  const { store } = useMerchantStore();
  const [period, setPeriod] = useState<ReportPeriod>('bulan_ini');
  const allowed = store.permissions.includes('kas.lihat_laporan');
  const hasProfitFeature = canUse('profit_report', storePlan(store));
  const { from, to } = periodRange(period, todayIsoDate());
  const report = useLoad(
    (signal) => (allowed && hasProfitFeature
      ? api.request('getProfitReport', { params: { storeId: store.storeId }, query: { from, to }, signal })
      : Promise.resolve(null)),
    `${store.storeId}:${from}:${to}:${allowed}:${hasProfitFeature}`,
  );
  const data = report.data ?? null;
  const rangeLabel = data ? formatReportRange(data.from, data.to) : formatReportRange(from, to);

  const periodTabs = REPORT_PERIODS.map((p) => ({ id: p.value, label: p.label }));

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-4">
      <PageHeader
        title="Untung rugi"
        subtitle={`Perkiraan laba bersih berdasarkan penjualan dan modal ${store.name} · ${rangeLabel}.`}
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Akses laporan dibatasi" description="Anda belum punya izin melihat laporan kas. Hubungi pemilik lapak." />
      ) : !hasProfitFeature ? (
        <>
          <CashSubnav current="untung_rugi" />
          <UpgradeHint feature="profit_report" title="Laporan untung rugi">Lihat untung rugi per periode dan untung tiap barang.</UpgradeHint>
        </>
      ) : (
        <>
          {data && (
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <AdminStatCard
                icon={TrendingUp}
                label="Untung rugi"
                value={formatRupiah(data.profit)}
                hint={rangeLabel}
                tone={data.profit < 0 ? 'warning' : 'success'}
              />
              <AdminStatCard
                icon={ArrowDownLeft}
                label="Penjualan"
                value={formatRupiah(data.salesWithCost)}
                hint="Barang dengan modal diketahui"
                tone="primary"
              />
              <AdminStatCard
                icon={Wallet}
                label="Untung kotor"
                value={formatRupiah(data.grossProfit)}
                hint="Penjualan dikurangi modal"
                tone="success"
              />
              <AdminStatCard
                icon={Receipt}
                label="Biaya operasional"
                value={formatRupiah(data.operatingExpenses)}
                hint="Biaya selain kulakan"
                tone="neutral"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <CashSubnav current="untung_rugi" />
            <AdminTabs
              ariaLabel="Periode laporan untung rugi"
              value={period}
              onChange={setPeriod}
              items={periodTabs}
            />
          </div>

          {report.error ? (
            <ErrorBlock error={report.error} onRetry={report.reload} retrying={report.loading} />
          ) : !data || report.loading ? (
            <StatusBlock kind="loading" title="Menghitung untung rugi…" />
          ) : (
            <ProfitReportBody key={`${period}:${data.from}`} data={data} />
          )}
        </>
      )}
    </main>
  );
}

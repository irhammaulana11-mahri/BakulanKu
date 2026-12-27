'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import {
  ArrowDownLeft,
  Receipt,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { AdminTabs } from '@/components/admin/tabs';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { todayIsoDate } from '@/lib/merchant/cash';
import { formatReportRange, periodRange, REPORT_PERIODS, type ReportPeriod } from '@/lib/merchant/cash-report';
import { useLoad } from '@/lib/use-load';
import { CashSubnav } from './cash-subnav';
import { ProfitReportBody } from './profit-report-body';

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

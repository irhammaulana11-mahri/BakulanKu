'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useState } from 'react';
import { AdminTabs } from '@/components/admin/tabs';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { SelectField } from '@/components/ui/select-field';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';
import { formatReportRange, periodRange, REPORT_PERIODS, type ReportPeriod } from '@/lib/merchant/cash-report';
import { profitLabel, quantityLabel, shareLabel } from '@/lib/merchant/best-sellers';
import { useLoad } from '@/lib/use-load';
import { CashSubnav } from './cash-subnav';

type Report = ResponseOf<'getBestSellers'>;

const SORTS = [
  { value: 'quantity', label: 'Paling banyak terjual' },
  { value: 'sales', label: 'Penjualan terbesar' },
  { value: 'profit', label: 'Untung terbesar' },
] as const;
const SOURCES = [
  { value: 'all', label: 'Semua penjualan' },
  { value: 'kasir', label: 'Kasir saja' },
  { value: 'online', label: 'Pesanan online saja' },
] as const;

/** The ranked products of a period: shared by the full page and the short card on the dashboard. */
export function BestSellerList({ report }: { report: Report }) {
  return (
    <ol className="divide-y">
      {report.items.map((item, index) => (
        <li key={item.productId ?? `${item.name}:${item.unit}`} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-sm font-extrabold text-primary-strong">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold break-words">{item.name}</p>
            <p className="text-sm text-muted-foreground">
              {quantityLabel(item.quantity, item.unit)} terjual · {formatRupiah(item.sales)} · {shareLabel(item.sales, report.totalSales)} dari penjualan
            </p>
            <p className="text-sm font-semibold text-foreground">{profitLabel(item.profit)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function BestSellersScreen() {
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('kas.lihat_laporan');
  const [period, setPeriod] = useState<ReportPeriod>('bulan_ini');
  const [sort, setSort] = useState<(typeof SORTS)[number]['value']>('quantity');
  const [source, setSource] = useState<(typeof SOURCES)[number]['value']>('all');
  const { from, to } = periodRange(period, todayIsoDate());
  const report = useLoad(
    (signal) => (allowed
      ? api.request('getBestSellers', { params: { storeId: store.storeId }, query: { from, to, sort, source, limit: 25 }, signal })
      : Promise.resolve(null)),
    `${store.storeId}:${from}:${to}:${sort}:${source}:${allowed}`,
  );
  const data = report.data ?? null;

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-4">
      <PageHeader
        title="Barang terlaris"
        subtitle={`Barang yang paling laku di ${store.name} · ${formatReportRange(data?.from ?? from, data?.to ?? to)}.`}
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Akses laporan dibatasi" description="Anda belum punya izin melihat laporan kas. Hubungi pemilik lapak." />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CashSubnav current="terlaris" />
            <AdminTabs
              ariaLabel="Periode barang terlaris"
              value={period}
              onChange={setPeriod}
              items={REPORT_PERIODS.map((p) => ({ id: p.value, label: p.label }))}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField label="Urutkan menurut" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
              {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectField>
            <SelectField label="Asal penjualan" value={source} onChange={(event) => setSource(event.target.value as typeof source)}>
              {SOURCES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectField>
          </div>

          {report.error ? (
            <ErrorBlock error={report.error} onRetry={report.reload} retrying={report.loading} />
          ) : !data || report.loading ? (
            <StatusBlock kind="loading" title="Menghitung barang terlaris…" />
          ) : data.items.length === 0 ? (
            <StatusBlock kind="empty" title="Belum ada penjualan" description="Belum ada penjualan selesai pada periode ini. Coba pilih periode lain." />
          ) : (
            <section aria-labelledby="peringkat" className="rounded-2xl border bg-card p-5 shadow-card">
              <h2 id="peringkat" className="mb-3 text-base font-extrabold">25 barang teratas · total penjualan {formatRupiah(data.totalSales)}</h2>
              <BestSellerList report={data} />
            </section>
          )}
        </>
      )}
    </main>
  );
}

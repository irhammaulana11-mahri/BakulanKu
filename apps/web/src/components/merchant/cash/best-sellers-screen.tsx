'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { AdminTabs } from '@/components/admin/tabs';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { todayIsoDate } from '@/lib/merchant/cash';
import { downloadBestSellersExcel, downloadStallsBestSellersExcel } from '@/lib/merchant/cash-export';
import { formatReportRange, periodRange, REPORT_PERIODS, type ReportPeriod } from '@/lib/merchant/cash-report';
import { profitLabel, quantityLabel, shareLabel } from '@/lib/merchant/best-sellers';
import { useLoad } from '@/lib/use-load';
import { CashSubnav } from './cash-subnav';

type Report = ResponseOf<'getBestSellers'>;
type CombinedReport = ResponseOf<'getStallsBestSellers'>;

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

/** The ranking over all stalls: same lines as above, and under each the stalls it sold in. */
function CombinedList({ report }: { report: CombinedReport }) {
  return (
    <ol className="divide-y">
      {report.items.map((item, index) => (
        <li key={`${item.name}:${item.unit}`} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-sm font-extrabold text-primary-strong">{index + 1}</span>
          <div className="min-w-0 flex-1">
            <p className="font-bold break-words">{item.name}</p>
            <p className="text-sm text-muted-foreground">
              {quantityLabel(item.quantity, item.unit)} terjual · {formatRupiah(item.sales)} · {shareLabel(item.sales, report.totalSales)} dari penjualan
            </p>
            <p className="text-sm font-semibold text-foreground">{profitLabel(item.profit)}</p>
            {item.byStall.length > 1 && (
              <p className="text-sm text-muted-foreground">{item.byStall.map((stall) => `${stall.name}: ${quantityLabel(stall.quantity, item.unit)}`).join(' · ')}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function BestSellersScreen() {
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('kas.lihat_laporan');
  const [period, setPeriod] = useState<ReportPeriod | 'bebas'>('bulan_ini');
  const today = todayIsoDate();
  const [pickedFrom, setPickedFrom] = useState(`${today.slice(0, 8)}01`);
  const [pickedTo, setPickedTo] = useState(today);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const canExport = canUse('excel_export', storePlan(store));
  const [sort, setSort] = useState<(typeof SORTS)[number]['value']>('quantity');
  const [source, setSource] = useState<(typeof SOURCES)[number]['value']>('all');
  const canAll = store.permissions.includes('lapak.kelola') && canUse('multi_stall', storePlan(store));
  const [scope, setScope] = useState<'ini' | 'semua'>('ini');
  const all = canAll && scope === 'semua';
  const { from, to } = period === 'bebas' ? { from: pickedFrom, to: pickedTo } : periodRange(period, today);
  const rangeProblem = pickedFrom && pickedTo && from > to ? 'Tanggal awal tidak boleh sesudah tanggal akhir.' : !from || !to ? 'Isi tanggal awal dan akhir.' : undefined;
  const combined = useLoad(
    (signal) => api.request('getStallsBestSellers', { params: { storeId: store.storeId }, query: { from, to, sort, source, limit: 25 }, signal }),
    all && !rangeProblem ? `${store.storeId}:${from}:${to}:${sort}:${source}:semua` : null,
  );
  const report = useLoad(
    (signal) => (allowed
      ? api.request('getBestSellers', { params: { storeId: store.storeId }, query: { from, to, sort, source, limit: 25 }, signal })
      : Promise.resolve(null)),
    allowed && !rangeProblem ? `${store.storeId}:${from}:${to}:${sort}:${source}` : null,
  );

  async function handleExport() {
    setExportBusy(true);
    setExportError(undefined);
    const query = { from, to, sort, source };
    setExportError(await (all ? downloadStallsBestSellersExcel(store.storeId, query) : downloadBestSellersExcel(store.storeId, query)));
    setExportBusy(false);
  }
  const data = report.data ?? null;

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-4">
      <PageHeader
        title="Barang terlaris"
        subtitle={`Barang yang paling laku di ${store.name}${rangeProblem ? '' : ` · ${formatReportRange(data?.from ?? from, data?.to ?? to)}`}.`}
        action={allowed && canExport ? (
          <Button
            type="button"
            variant="outline"
            loading={exportBusy}
            disabled={Boolean(rangeProblem)}
            onClick={handleExport}
            className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
          >
            {!exportBusy && <Download aria-hidden className="size-4 text-primary-strong" />}
            {all ? 'Unduh Excel semua lapak' : 'Unduh Excel'}
          </Button>
        ) : undefined}
      />
      {exportError ? <p role="alert" className="font-semibold text-destructive">{exportError}</p> : null}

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
              items={[...REPORT_PERIODS.map((p) => ({ id: p.value, label: p.label })), { id: 'bebas' as const, label: 'Pilih tanggal' }]}
            />
          </div>

          {period === 'bebas' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField label="Dari tanggal" type="date" value={pickedFrom} max={pickedTo || undefined} onChange={(event) => setPickedFrom(event.target.value)} />
              <TextField label="Sampai tanggal" type="date" value={pickedTo} min={pickedFrom || undefined} max={today} onChange={(event) => setPickedTo(event.target.value)} error={rangeProblem} />
            </div>
          )}

          <div className={canAll ? 'grid grid-cols-1 gap-3 sm:grid-cols-3' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
            {canAll && (
              <SelectField label="Lapak" value={scope} onChange={(event) => setScope(event.target.value as typeof scope)}>
                <option value="ini">Lapak ini saja</option>
                <option value="semua">Semua lapak Anda</option>
              </SelectField>
            )}
            <SelectField label="Urutkan menurut" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
              {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectField>
            <SelectField label="Asal penjualan" value={source} onChange={(event) => setSource(event.target.value as typeof source)}>
              {SOURCES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectField>
          </div>

          {rangeProblem && period === 'bebas' ? null : all ? (
            combined.error ? (
              <ErrorBlock error={combined.error} onRetry={combined.reload} retrying={combined.loading} />
            ) : !combined.data || combined.loading ? (
              <StatusBlock kind="loading" title="Menghitung barang terlaris semua lapak…" />
            ) : combined.data.items.length === 0 ? (
              <StatusBlock kind="empty" title="Belum ada penjualan" description="Belum ada penjualan selesai di lapak mana pun pada periode ini." />
            ) : (
              <section aria-labelledby="peringkat-semua" className="rounded-2xl border bg-card p-5 shadow-card">
                <h2 id="peringkat-semua" className="mb-3 text-base font-extrabold">
                  25 barang teratas dari {combined.data.stallCount} lapak · total penjualan {formatRupiah(combined.data.totalSales)}
                </h2>
                <CombinedList report={combined.data} />
              </section>
            )
          ) : report.error ? (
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

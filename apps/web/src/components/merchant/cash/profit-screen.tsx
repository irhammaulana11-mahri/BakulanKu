'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/form-controls';
import { RupiahAmount } from '@/components/ui/rupiah-amount';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { expenseCategoryLabel, todayIsoDate } from '@/lib/merchant/cash';
import { formatReportRange, periodRange, REPORT_PERIODS, type ReportPeriod } from '@/lib/merchant/cash-report';
import { storePlan } from '@/lib/merchant/access';
import { useLoad } from '@/lib/use-load';

function Report({ period }: { period: ReportPeriod }) {
  const { store } = useMerchantStore();
  const { from, to } = periodRange(period, todayIsoDate());
  const report = useLoad((signal) => api.request('getProfitReport', { params: { storeId: store.storeId }, query: { from, to }, signal }), `${store.storeId}:${from}:${to}`);
  if (report.error) return <ErrorBlock error={report.error} onRetry={report.reload} retrying={report.loading} />;
  const data = report.data;
  if (!data || report.loading) return <StatusBlock kind="loading" title="Menyusun laporan…" />;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{formatReportRange(data.from, data.to)}</p>
      {!data.complete && (
        <div role="note" className="flex gap-3 rounded-lg border border-primary bg-primary-soft p-3 text-primary-strong">
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p className="text-sm">
            Laporan belum lengkap. {data.linesWithoutCost} barang terjual senilai {formatRupiah(data.salesWithoutCost)} belum diketahui modalnya
            (stoknya kosong atau stoknya tidak dicatat), jadi tidak ikut dihitung di untung rugi. Catat kulakannya agar modalnya terhitung.
          </p>
        </div>
      )}
      <Card className="flex flex-col gap-3">
        <RupiahAmount label="Untung rugi" amount={data.profit} size="lg" tone={data.profit < 0 ? 'accent' : 'success'} />
        <dl className="flex flex-col gap-2 border-t pt-3 text-base">
          <div className="flex justify-between gap-3"><dt>Penjualan (dengan modal diketahui)</dt><dd className="font-bold tabular-nums">{formatRupiah(data.salesWithCost)}</dd></div>
          <div className="flex justify-between gap-3"><dt>Modal barang terjual</dt><dd className="font-bold tabular-nums">−{formatRupiah(data.costOfGoods)}</dd></div>
          <div className="flex justify-between gap-3 border-t pt-2"><dt>Untung kotor</dt><dd className="font-bold tabular-nums">{formatRupiah(data.grossProfit)}</dd></div>
          <div className="flex justify-between gap-3"><dt>Biaya (selain kulakan)</dt><dd className="font-bold tabular-nums">−{formatRupiah(data.operatingExpenses)}</dd></div>
        </dl>
        <p className="text-sm text-muted-foreground">
          Kulakan tidak dihitung sebagai biaya. Uangnya sudah keluar, tetapi barangnya masih jadi stok. Modalnya masuk ke laporan ini saat barangnya terjual.
        </p>
      </Card>

      {data.expensesByCategory.length > 0 && (
        <section aria-labelledby="biaya" className="flex flex-col gap-2">
          <h2 id="biaya" className="text-lg font-extrabold">Biaya menurut jenis</h2>
          <ul className="flex flex-col gap-2">
            {data.expensesByCategory.map((row) => (
              <li key={row.category} className="flex items-center justify-between rounded-lg border bg-card p-3">
                <span className="font-semibold">{expenseCategoryLabel(row.category)}</span>
                <span className="font-bold tabular-nums">{formatRupiah(row.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.products.length > 0 && (
        <section aria-labelledby="barang" className="flex flex-col gap-2">
          <h2 id="barang" className="text-lg font-extrabold">Untung tiap barang</h2>
          <p className="text-sm text-muted-foreground">Paling banyak 20 barang dengan untung terbesar yang modalnya diketahui.</p>
          <ul className="flex flex-col gap-2">
            {data.products.map((row) => (
              <li key={row.productName} className="flex items-start justify-between gap-3 rounded-lg border bg-card p-3">
                <span>
                  <span className="block font-bold">{row.productName}</span>
                  <span className="block text-sm text-muted-foreground">Jual {formatRupiah(row.sales)} · modal {formatRupiah(row.costOfGoods)}</span>
                </span>
                <span className="font-bold tabular-nums">{formatRupiah(row.profit)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function ProfitScreen() {
  const { store } = useMerchantStore();
  const [period, setPeriod] = useState<ReportPeriod>('bulan_ini');
  const allowed = store.permissions.includes('kas.lihat_laporan');
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <PageHeader title="Untung rugi" subtitle={store.name} backHref="/pedagang/kas/laporan" />
      {!allowed ? (
        <StatusBlock kind="empty" title="Akses laporan dibatasi" description="Anda belum punya izin melihat laporan. Hubungi pemilik lapak." />
      ) : !canUse('profit_report', storePlan(store)) ? (
        <UpgradeHint feature="profit_report" title="Laporan untung rugi">Lihat untung rugi per periode dan untung tiap barang.</UpgradeHint>
      ) : (
        <>
          <ChoiceChips legend="Periode" name="profit-period" options={REPORT_PERIODS} value={period} onChange={setPeriod} />
          <Report key={period} period={period} />
        </>
      )}
    </main>
  );
}

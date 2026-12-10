'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { ChevronRight, Download } from 'lucide-react';
import Link from 'next/link';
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
import { CASH_CHANNEL_LABELS, expenseCategoryLabel, formatCashDate, todayIsoDate } from '@/lib/merchant/cash';
import { formatReportRange, periodRange, REPORT_PERIODS, type ReportPeriod } from '@/lib/merchant/cash-report';
import { storePlan } from '@/lib/merchant/access';
import { downloadCashExcel } from '@/lib/merchant/cash-export';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { useLoad } from '@/lib/use-load';

function ExcelDownload({ from, to }: { from: string; to: string }) {
  const { store } = useMerchantStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!canUse('excel_export', storePlan(store))) {
    return <UpgradeHint feature="excel_export" title="Unduh ke Excel">Simpan laporan ini sebagai berkas Excel.</UpgradeHint>;
  }
  async function save() {
    setBusy(true);
    setError(undefined);
    setError(await downloadCashExcel(store.storeId, { from, to }));
    setBusy(false);
  }
  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="outline" size="lg" loading={busy} onClick={save}><Download aria-hidden />Unduh Excel</Button>
      <p className="text-sm text-muted-foreground">Berisi ringkasan dan catatan kas periode ini. Tanpa nama atau nomor HP pembeli.</p>
      <FormError message={error ?? ''} />
    </div>
  );
}

function Report({ period }: { period: ReportPeriod }) {
  const { store } = useMerchantStore();
  const { from, to } = periodRange(period, todayIsoDate());
  const report = useLoad((signal) => api.request('getCashReport', { params: { storeId: store.storeId }, query: { from, to }, signal }), `${store.storeId}:${from}:${to}`);
  if (report.error) return <ErrorBlock error={report.error} onRetry={report.reload} retrying={report.loading} />;
  const data = report.data;
  if (!data || report.loading) return <StatusBlock kind="loading" title="Menyusun laporan…" />;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{formatReportRange(data.from, data.to)}</p>
      <Card className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg bg-success-soft/50 p-3"><RupiahAmount label="Uang masuk" amount={data.moneyIn} size="md" tone="success" /></div>
          <div className="rounded-lg bg-primary-soft/60 p-3"><RupiahAmount label="Uang keluar" amount={data.moneyOut} size="md" tone="accent" /></div>
        </div>
        <div className="border-t pt-3"><RupiahAmount label="Selisih (uang masuk dikurangi uang keluar)" amount={data.net} size="lg" /></div>
      </Card>

      {data.days.length === 0 ? (
        <StatusBlock kind="empty" title="Belum ada uang masuk atau keluar" description="Tidak ada catatan kas pada periode ini." />
      ) : (
        <>
          <section aria-labelledby="per-hari" className="flex flex-col gap-2">
            <h2 id="per-hari" className="text-lg font-extrabold">Per hari</h2>
            <ul className="flex flex-col gap-2">
              {[...data.days].reverse().map((day) => (
                <li key={day.date} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
                  <span className="font-semibold">{formatCashDate(day.date)}</span>
                  <span className="text-right text-sm tabular-nums">
                    <span className="block font-bold text-success-strong">Masuk {formatRupiah(day.moneyIn)}</span>
                    <span className="block font-bold text-primary-strong">Keluar {formatRupiah(day.moneyOut)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {data.inByChannel.length > 0 && (
            <section aria-labelledby="per-cara" className="flex flex-col gap-2">
              <h2 id="per-cara" className="text-lg font-extrabold">Uang masuk menurut cara bayar</h2>
              <ul className="flex flex-col gap-2">
                {data.inByChannel.map((row) => (
                  <li key={row.channel ?? 'lain'} className="flex items-center justify-between rounded-lg border bg-card p-3">
                    <span className="font-semibold">{row.channel ? CASH_CHANNEL_LABELS[row.channel] : 'Lainnya'}</span>
                    <span className="font-bold tabular-nums">{formatRupiah(row.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.outByCategory.length > 0 && (
            <section aria-labelledby="per-jenis" className="flex flex-col gap-2">
              <h2 id="per-jenis" className="text-lg font-extrabold">Uang keluar menurut jenis</h2>
              <ul className="flex flex-col gap-2">
                {data.outByCategory.map((row) => (
                  <li key={row.category} className="flex items-center justify-between rounded-lg border bg-card p-3">
                    <span className="font-semibold">{expenseCategoryLabel(row.category)}</span>
                    <span className="font-bold tabular-nums">{formatRupiah(row.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <ExcelDownload from={data.from} to={data.to} />
      <p className="text-sm text-muted-foreground">Ini laporan uang masuk dan keluar, bukan untung rugi.</p>
      {canUse('profit_report', storePlan(store)) ? (
        <Link href="/pedagang/kas/untung-rugi" className="flex min-h-14 items-center justify-between rounded-lg border bg-card px-3 font-bold focus-visible:outline-2 focus-visible:outline-ring">
          Lihat untung rugi<ChevronRight aria-hidden className="size-5 text-muted-foreground" />
        </Link>
      ) : (
        <UpgradeHint feature="profit_report" title="Laporan untung rugi">Lihat untung rugi per periode dan untung tiap barang.</UpgradeHint>
      )}
    </div>
  );
}

export function CashReportScreen() {
  const { store } = useMerchantStore();
  const [period, setPeriod] = useState<ReportPeriod>('bulan_ini');
  const allowed = store.permissions.includes('kas.lihat_laporan');
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <PageHeader title="Laporan kas" subtitle={store.name} backHref="/pedagang/kas" />
      {!allowed ? (
        <StatusBlock kind="empty" title="Akses laporan dibatasi" description="Anda belum punya izin melihat laporan kas. Hubungi pemilik lapak." />
      ) : (
        <>
          <ChoiceChips legend="Periode" name="report-period" options={REPORT_PERIODS} value={period} onChange={setPeriod} />
          <Report key={period} period={period} />
        </>
      )}
    </main>
  );
}

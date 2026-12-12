'use client';

import {
  INVOICE_STATUSES,
  PLAN_GRACE_DAYS,
  PLAN_LABELS,
  effectivePlan,
  formatRupiah,
  graceEndsAt,
} from '@bakulanku/shared';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Eye,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PlanRequestsSection } from './plan-requests';

type Billing = ResponseOf<'getMerchantBilling'>;
type InvoiceItem = Billing['invoices'][number];

const STATUS_LABELS: Record<(typeof INVOICE_STATUSES)[number], string> = {
  belum_dibayar: 'Belum dibayar',
  lunas: 'Lunas',
  batal: 'Dibatalkan',
};
const CYCLE_LABELS = { bulanan: 'Bulanan', tahunan: 'Tahunan' } as const;
const dateOnly = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
const day = (isoDate: string) => dateOnly.format(new Date(`${isoDate}T00:00:00+07:00`));

function TransferTo({ account }: { account: NonNullable<Billing['payTo']> }) {
  const [notice, setNotice] = useState('');
  const [copyError, setCopyError] = useState('');

  async function copy() {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      setNotice('Nomor rekening tujuan disalin.');
    } catch {
      setCopyError('Nomor belum bisa disalin otomatis. Tekan lama pada nomornya.');
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-primary/35 bg-surface/70 p-5 shadow-card">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <h3 className="text-base font-extrabold">Instruksi Transfer</h3>
        <Badge tone="warning">Menunggu bayar</Badge>
      </div>

      <dl className="divide-y">
        <div className="flex items-center justify-between gap-4 py-2 first:pt-0">
          <dt className="text-sm text-muted-foreground">Bank</dt>
          <dd className="text-sm font-bold">{account.bankName}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2">
          <dt className="text-sm text-muted-foreground">Nomor rekening</dt>
          <dd className="text-sm font-extrabold tabular-nums">{account.accountNumber}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2 last:pb-0">
          <dt className="text-sm text-muted-foreground">Atas nama</dt>
          <dd className="text-right text-sm font-bold">{account.accountHolder}</dd>
        </div>
      </dl>

      <Button type="button" variant="outline" onClick={copy} className="w-full gap-2">
        <Copy aria-hidden className="size-4" />
        Salin nomor rekening
      </Button>

      {copyError && <p role="status" className="text-xs text-muted-foreground">{copyError}</p>}
    </div>
  );
}

function InvoicePreviewDrawer({
  invoice,
  payTo,
  onClose,
}: {
  invoice: InvoiceItem | null;
  payTo: Billing['payTo'];
  onClose: () => void;
}) {
  return (
    <PreviewDrawer
      open={invoice !== null}
      onOpenChange={(open) => !open && onClose()}
      title={invoice ? `Tagihan Paket ${PLAN_LABELS[invoice.plan]}` : 'Detail Tagihan'}
      subtitle={invoice ? `${CYCLE_LABELS[invoice.cycle]} · ${day(invoice.periodStart)} – ${day(invoice.periodEnd)}` : undefined}
      footer={(
        <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onClose}>
          Tutup
        </Button>
      )}
    >
      {invoice ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border bg-surface p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Nominal tagihan</p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums">{formatRupiah(invoice.amount)}</p>
            </div>
            <Badge tone={invoice.status === 'lunas' ? 'success' : invoice.status === 'batal' ? 'neutral' : 'warning'}>
              {STATUS_LABELS[invoice.status]}
            </Badge>
          </div>

          <dl className="divide-y rounded-2xl border bg-card px-4 py-1 text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted-foreground">Paket &amp; siklus</dt>
              <dd className="font-bold">
                {PLAN_LABELS[invoice.plan]} ({CYCLE_LABELS[invoice.cycle]})
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted-foreground">Periode aktif</dt>
              <dd className="text-right font-semibold tabular-nums">
                {day(invoice.periodStart)} – {day(invoice.periodEnd)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted-foreground">Batas bayar</dt>
              <dd className="font-semibold tabular-nums">{day(invoice.dueDate)}</dd>
            </div>
            {invoice.paidAt ? (
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted-foreground">Tanggal lunas</dt>
                <dd className="font-semibold tabular-nums text-success-strong">
                  {dateOnly.format(new Date(invoice.paidAt))}
                </dd>
              </div>
            ) : null}
          </dl>

          {invoice.status === 'belum_dibayar' && payTo ? <TransferTo account={payTo} /> : null}
        </div>
      ) : null}
    </PreviewDrawer>
  );
}

function View({ data }: { data: Billing }) {
  const { store } = useMerchantStore();
  const wide = useWide();
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null);
  const pagedInvoices = useClientPagination(data.invoices, 10);

  const planState = storePlan(store);
  const now = new Date();
  const activePlan = effectivePlan(planState, now);
  const periodEnd = data.periodEndsAt ? new Date(data.periodEndsAt) : null;
  const graceEnd = periodEnd ? graceEndsAt(periodEnd) : null;
  const trialEnd = planState.trialEndsAt;

  const isTrialing = trialEnd != null && trialEnd > now && data.plan === 'pemula';
  const isLapsed = data.plan !== 'pemula' && graceEnd !== null && now >= graceEnd;
  const isInGrace = data.plan !== 'pemula' && periodEnd !== null && now >= periodEnd && !isLapsed;

  const statusTone = isLapsed ? 'warning' : isInGrace ? 'warning' : 'success';
  const statusLabel = isLapsed
    ? 'Masa berlaku habis'
    : isInGrace
      ? 'Masa tenggang'
      : isTrialing
        ? 'Masa uji coba'
        : 'Aktif';

  const validUntilText = isTrialing && trialEnd
    ? dateOnly.format(trialEnd)
    : periodEnd
      ? dateOnly.format(periodEnd)
      : 'Tanpa batas';

  const graceUntilText = data.plan !== 'pemula' && graceEnd
    ? dateOnly.format(graceEnd)
    : '-';

  const unpaid = data.invoices.filter((invoice) => invoice.status === 'belum_dibayar');

  return (
    <div className="space-y-5">
      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          icon={Crown}
          label="Paket berlaku"
          value={PLAN_LABELS[activePlan]}
          hint={
            isLapsed
              ? `Paket ${PLAN_LABELS[data.plan]} diturunkan ke Pemula`
              : isTrialing
                ? 'Uji coba fitur Pedagang'
                : data.plan === 'pemula'
                  ? 'Paket gratis'
                  : `Siklus ${CYCLE_LABELS[data.cycle]}`
          }
          tone={isLapsed ? 'warning' : 'primary'}
        />
        <AdminStatCard
          icon={CalendarClock}
          label="Berlaku sampai"
          value={validUntilText}
          hint={
            isTrialing
              ? 'Akhir masa uji coba'
              : periodEnd
                ? 'Akhir periode aktif'
                : 'Paket Pemula aktif selamanya'
          }
          tone={isInGrace || isLapsed ? 'warning' : 'success'}
        />
        <AdminStatCard
          icon={Clock}
          label="Batas masa tenggang"
          value={graceUntilText}
          hint={
            data.plan !== 'pemula' && graceEnd
              ? `${PLAN_GRACE_DAYS} hari setelah masa aktif berakhir`
              : 'Khusus paket berbayar'
          }
          tone={isInGrace ? 'warning' : 'neutral'}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Active Plan, Rules & Payment Instruction */}
        <div className="space-y-5 lg:col-span-5">
          <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 border-b pb-3">
              <h3 className="text-base font-extrabold">Status &amp; Ketentuan Paket</h3>
              <Badge tone={statusTone}>{statusLabel}</Badge>
            </div>

            <dl className="divide-y text-sm">
              <div className="flex items-center justify-between gap-4 py-2 first:pt-0">
                <dt className="text-muted-foreground">Paket terdaftar</dt>
                <dd className="font-bold">{PLAN_LABELS[data.plan]}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2">
                <dt className="text-muted-foreground">Paket berlaku</dt>
                <dd className="font-bold text-foreground">{PLAN_LABELS[activePlan]}</dd>
              </div>
              {data.plan !== 'pemula' && (
                <div className="flex items-center justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">Siklus tagihan</dt>
                  <dd className="font-semibold">{CYCLE_LABELS[data.cycle]}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 py-2 last:pb-0">
                <dt className="text-muted-foreground">Berlaku sampai</dt>
                <dd className="font-bold tabular-nums">{validUntilText}</dd>
              </div>
            </dl>

            <div
              role="note"
              className={
                isInGrace || isLapsed
                  ? 'flex items-start gap-2.5 rounded-xl border border-primary/30 bg-primary-soft/60 p-3.5 text-xs leading-relaxed text-foreground'
                  : 'flex items-start gap-2.5 rounded-xl border border-border/70 bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground'
              }
            >
              {isInGrace || isLapsed ? (
                <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
              ) : (
                <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-strong" />
              )}
              <div className="space-y-1">
                {isLapsed ? (
                  <p>
                    Masa aktif dan masa tenggang {PLAN_GRACE_DAYS} hari telah lewat tanpa perpanjangan. Paket lapak Anda diturunkan otomatis ke <strong>Pemula</strong> (batas 100 transaksi per bulan, batas 100 produk, dan lapak tambahan masuk mode baca) hingga perpanjangan dilunasi.
                  </p>
                ) : isInGrace ? (
                  <p>
                    Paket Anda melewati tanggal berlaku dan sedang berada di <strong>masa tenggang {PLAN_GRACE_DAYS} hari</strong> (sampai <strong>{graceUntilText}</strong>). Segera lakukan perpanjangan agar tidak diturunkan ke paket <strong>Pemula</strong>.
                  </p>
                ) : (
                  <p>
                    Sesuai ketentuan, paket berbayar yang melewati tanggal berlaku mendapat <strong>masa tenggang {PLAN_GRACE_DAYS} hari</strong> sebelum otomatis diturunkan ke <strong>Pemula</strong> (batas 100 transaksi per bulan dan 100 produk; lapak tambahan Juragan menjadi mode baca).
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
              <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
              <span>
                Perpanjangan atau perubahan paket diproses lewat tagihan transfer manual oleh admin platform. Setelah dana terverifikasi, admin menandai tagihan lunas dan masa aktif diperbarui.
              </span>
            </div>
          </div>

          {unpaid.length > 0 && (
            data.payTo ? (
              <TransferTo account={data.payTo} />
            ) : (
              <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground shadow-card">
                Ada tagihan yang belum dibayar, tetapi rekening tujuan transfer belum diisi admin. Hubungi bantuan.
              </p>
            )
          )}
        </div>

        {/* Right: Invoices */}
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-7">
          <div className="border-b bg-card px-5 py-4">
            <h3 className="text-base font-extrabold">Riwayat Tagihan</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Daftar tagihan perpanjangan dan perubahan paket lapak Anda.
            </p>
          </div>

          {data.invoices.length === 0 ? (
            <div className="p-5">
              <StatusBlock kind="empty" title="Belum ada tagihan" description="Tagihan langganan akan muncul di sini saat jatuh tempo atau dibuat oleh admin." />
            </div>
          ) : wide ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <caption className="sr-only">Riwayat tagihan langganan</caption>
                <thead className="border-b bg-surface">
                  <tr>
                    <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Paket &amp; Periode</th>
                    <th scope="col" className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Nominal</th>
                    <th scope="col" className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Status</th>
                    <th scope="col" className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pagedInvoices.pageItems.map((invoice) => (
                    <tr key={invoice.id} className="transition-colors hover:bg-surface/80">
                      <td className="px-5 py-3.5">
                        <p className="text-sm font-bold text-foreground">
                          Paket {PLAN_LABELS[invoice.plan]} ({CYCLE_LABELS[invoice.cycle]})
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {day(invoice.periodStart)} – {day(invoice.periodEnd)}
                          {invoice.status === 'belum_dibayar' ? ` · Bayar sebelum ${day(invoice.dueDate)}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-right text-sm font-extrabold tabular-nums whitespace-nowrap">
                        {formatRupiah(invoice.amount)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <Badge tone={invoice.status === 'lunas' ? 'success' : invoice.status === 'batal' ? 'neutral' : 'warning'}>
                          {STATUS_LABELS[invoice.status]}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Lihat detail tagihan ${PLAN_LABELS[invoice.plan]}`}
                          title="Lihat detail"
                          onClick={() => setSelectedInvoice(invoice)}
                        >
                          <Eye aria-hidden className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="divide-y">
              {pagedInvoices.pageItems.map((invoice) => (
                <li key={invoice.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedInvoice(invoice)}
                    className="w-full space-y-1.5 p-4 text-left transition-colors hover:bg-surface"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold tabular-nums">{formatRupiah(invoice.amount)}</span>
                      <Badge tone={invoice.status === 'lunas' ? 'success' : invoice.status === 'batal' ? 'neutral' : 'warning'}>
                        {STATUS_LABELS[invoice.status]}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Paket {PLAN_LABELS[invoice.plan]} ({CYCLE_LABELS[invoice.cycle]}), {day(invoice.periodStart)} – {day(invoice.periodEnd)}.
                      {invoice.status === 'belum_dibayar' ? ` Bayar sebelum ${day(invoice.dueDate)}.` : ''}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {data.invoices.length > 0 && (
            <TablePagination
              embedded
              page={pagedInvoices.page}
              pageSize={pagedInvoices.pageSize}
              totalPages={pagedInvoices.totalPages}
              totalItems={pagedInvoices.totalItems}
              startIndex={pagedInvoices.startIndex}
              endIndex={pagedInvoices.endIndex}
              onPageChange={pagedInvoices.setPage}
              onPageSizeChange={pagedInvoices.setPageSize}
            />
          )}
        </div>
      </div>

      <InvoicePreviewDrawer
        invoice={selectedInvoice}
        payTo={data.payTo}
        onClose={() => setSelectedInvoice(null)}
      />
    </div>
  );
}

export function BillingSection() {
  const { store } = useMerchantStore();
  const billing = useLoad((signal) => api.request('getMerchantBilling', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (billing.data) {
    return (
      <div className="space-y-6">
        <View key={store.storeId} data={billing.data} />
        <PlanRequestsSection />
      </div>
    );
  }
  if (billing.error) return <ErrorBlock error={billing.error} onRetry={billing.reload} retrying={billing.loading} />;
  return <StatusBlock kind="loading" title="Memuat langganan…" />;
}

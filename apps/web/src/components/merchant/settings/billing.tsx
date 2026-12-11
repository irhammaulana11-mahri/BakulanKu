'use client';

import { INVOICE_STATUSES, PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

type Billing = ResponseOf<'getMerchantBilling'>;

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
    <div className="flex flex-col gap-3 rounded-2xl border border-primary/40 bg-surface/60 p-5 shadow-card">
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

      <Button
        type="button"
        variant="ghost"
        onClick={copy}
        className="w-full gap-2 border border-border bg-card text-foreground hover:bg-surface"
      >
        <Copy aria-hidden className="size-4" />
        Salin nomor rekening
      </Button>

      {copyError && <p role="status" className="text-xs text-muted-foreground">{copyError}</p>}
    </div>
  );
}

function View({ data }: { data: Billing }) {
  const wide = useWide();
  const unpaid = data.invoices.filter((invoice) => invoice.status === 'belum_dibayar');

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      {/* Left: Active Plan & Payment Instruction */}
      <div className="space-y-5 lg:col-span-5">
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
          <div className="flex items-center justify-between gap-2 border-b pb-3">
            <h3 className="text-base font-extrabold">Paket Aktif</h3>
            <Badge tone="success">{PLAN_LABELS[data.plan]}</Badge>
          </div>
          <dl className="divide-y">
            <div className="flex items-center justify-between gap-4 py-2 first:pt-0">
              <dt className="text-sm text-muted-foreground">Nama paket</dt>
              <dd className="text-sm font-bold">{PLAN_LABELS[data.plan]}</dd>
            </div>
            {data.plan !== 'pemula' && (
              <div className="flex items-center justify-between gap-4 py-2">
                <dt className="text-sm text-muted-foreground">Siklus</dt>
                <dd className="text-sm font-semibold">{CYCLE_LABELS[data.cycle]}</dd>
              </div>
            )}
            {data.periodEndsAt && (
              <div className="flex items-center justify-between gap-4 py-2 last:pb-0">
                <dt className="text-sm text-muted-foreground">Berlaku sampai</dt>
                <dd className="text-sm font-bold tabular-nums">{dateOnly.format(new Date(data.periodEndsAt))}</dd>
              </div>
            )}
          </dl>
          <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
            Pembayaran langganan dilakukan lewat transfer manual. Setelah dana masuk, admin menandai tagihan lunas dan paket Anda diperbarui.
          </p>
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
            Daftar tagihan perpanjangan paket lapak Anda.
          </p>
        </div>

        {data.invoices.length === 0 ? (
          <div className="p-5">
            <StatusBlock kind="empty" title="Belum ada tagihan" description="Tagihan langganan akan muncul di sini saat jatuh tempo." />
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
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.invoices.map((invoice) => (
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {data.invoices.map((invoice) => (
              <li key={invoice.id} className="space-y-1.5 p-4">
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
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function BillingSection() {
  const { store } = useMerchantStore();
  const billing = useLoad((signal) => api.request('getMerchantBilling', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (billing.data) return <View key={store.storeId} data={billing.data} />;
  if (billing.error) return <ErrorBlock error={billing.error} onRetry={billing.reload} retrying={billing.loading} />;
  return <StatusBlock kind="loading" title="Memuat langganan…" />;
}

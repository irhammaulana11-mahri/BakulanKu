'use client';

import { INVOICE_STATUSES, PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

type Billing = ResponseOf<'getMerchantBilling'>;

const STATUS_LABELS: Record<(typeof INVOICE_STATUSES)[number], string> = { belum_dibayar: 'Belum dibayar', lunas: 'Lunas', batal: 'Dibatalkan' };
const CYCLE_LABELS = { bulanan: 'bulanan', tahunan: 'tahunan' } as const;
const dateOnly = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
const day = (isoDate: string) => dateOnly.format(new Date(`${isoDate}T00:00:00+07:00`));

function TransferTo({ account }: { account: NonNullable<Billing['payTo']> }) {
  const [copied, setCopied] = useState<'yes' | 'no'>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border-2 border-primary-strong bg-card p-3">
      <h3 className="font-extrabold">Transfer ke rekening ini</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-sm font-semibold text-muted-foreground">Bank</dt><dd className="font-semibold">{account.bankName}</dd>
        <dt className="text-sm font-semibold text-muted-foreground">Nomor</dt><dd className="font-semibold tabular-nums">{account.accountNumber}</dd>
        <dt className="text-sm font-semibold text-muted-foreground">Atas nama</dt><dd className="font-semibold">{account.accountHolder}</dd>
      </dl>
      <Button type="button" variant="outline" onClick={copy}>Salin nomor rekening</Button>
      <p role="status" className="text-sm font-semibold">
        {copied === 'yes' && 'Nomor rekening disalin.'}
        {copied === 'no' && 'Nomor belum bisa disalin otomatis. Salin dengan menekan lama pada nomornya.'}
      </p>
    </div>
  );
}

function View({ data }: { data: Billing }) {
  const unpaid = data.invoices.filter((invoice) => invoice.status === 'belum_dibayar');
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border bg-card p-3">
        <dt className="text-sm font-semibold text-muted-foreground">Paket</dt>
        <dd className="font-semibold">{PLAN_LABELS[data.plan]}{data.plan !== 'pemula' ? ` (${CYCLE_LABELS[data.cycle]})` : ''}</dd>
        {data.periodEndsAt && (
          <>
            <dt className="text-sm font-semibold text-muted-foreground">Berlaku sampai</dt>
            <dd className="font-semibold">{dateOnly.format(new Date(data.periodEndsAt))}</dd>
          </>
        )}
      </dl>
      {unpaid.length > 0 && (data.payTo
        ? <TransferTo account={data.payTo} />
        : <p className="rounded-lg border bg-card p-3">Ada tagihan yang belum dibayar, tetapi rekening tujuan transfer belum diisi admin. Hubungi bantuan.</p>)}
      {data.invoices.length === 0 ? <p className="rounded-lg border bg-card p-3">Belum ada tagihan.</p> : (
        <ul className="flex flex-col gap-2">
          {data.invoices.map((invoice) => (
            <li key={invoice.id} className="rounded-lg border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold tabular-nums">{formatRupiah(invoice.amount)}</span>
                <Badge tone={invoice.status === 'lunas' ? 'success' : invoice.status === 'batal' ? 'neutral' : 'warning'}>{STATUS_LABELS[invoice.status]}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Paket {PLAN_LABELS[invoice.plan]} ({CYCLE_LABELS[invoice.cycle]}), {day(invoice.periodStart)} sampai {day(invoice.periodEnd)}.
                {invoice.status === 'belum_dibayar' ? ` Bayar sebelum ${day(invoice.dueDate)}.` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        Bayar lewat transfer manual. Setelah uangnya masuk, admin menandai tagihan lunas dan paket Anda diperbarui. Belum ada pembayaran lewat aplikasi.
      </p>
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

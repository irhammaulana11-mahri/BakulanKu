'use client';

import { PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { type Billing, type InvoiceItem, STATUS_LABELS, CYCLE_LABELS, dateOnly, day } from './billing-shared';
import { TransferTo } from './billing-transfer-to';

export function InvoicePreviewDrawer({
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

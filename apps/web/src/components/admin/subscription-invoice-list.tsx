import { PLAN_LABELS, formatRupiah, INVOICE_STATUSES } from '@bakulanku/shared';
import { formatTime } from '@/app/(admin)/admin/labels';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CYCLE_LABELS } from '@/lib/admin/subscription-form';
import type { ResponseOf } from '@/lib/api';

type Data = ResponseOf<'getAdminSubscription'>;
type Invoice = Data['invoices'][number];

const INVOICE_LABELS: Record<(typeof INVOICE_STATUSES)[number], string> = {
  belum_dibayar: 'Belum dibayar', lunas: 'Lunas', batal: 'Dibatalkan',
};
const dateOnly = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
const day = (isoDate: string) => dateOnly.format(new Date(`${isoDate}T00:00:00+07:00`));

/** Invoices of one store with the pay and cancel actions for unpaid ones. */
export function SubscriptionInvoiceList({ invoices, onSettle }: {
  invoices: Invoice[];
  onSettle: (invoice: Invoice, mode: 'pay' | 'cancel') => void;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {invoices.map((invoice) => (
        <li key={invoice.id} className="rounded-xl border border-border bg-surface/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-base font-extrabold tabular-nums text-foreground">{formatRupiah(invoice.amount)}</span>
            <Badge tone={invoice.status === 'lunas' ? 'success' : invoice.status === 'batal' ? 'neutral' : 'warning'}>
              {INVOICE_LABELS[invoice.status]}
            </Badge>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            Paket {PLAN_LABELS[invoice.plan]}{invoice.cycle ? ` (${CYCLE_LABELS[invoice.cycle]})` : ''}, {day(invoice.periodStart)} sampai {day(invoice.periodEnd)}. Jatuh tempo {day(invoice.dueDate)}
            {invoice.paidAt ? `, dibayar ${formatTime(invoice.paidAt)}` : ''}.
            {invoice.reference ? ` Catatan transfer: ${invoice.reference}.` : ''}
          </p>
          {invoice.status === 'belum_dibayar' && (
            <div className="mt-3 flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center">
              <Button
                size="default"
                className="w-full sm:w-auto"
                onClick={() => { onSettle(invoice, 'pay'); }}
              >
                Tandai lunas
              </Button>
              <Button
                size="default"
                variant="outline"
                className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                onClick={() => { onSettle(invoice, 'cancel'); }}
              >
                Batalkan
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

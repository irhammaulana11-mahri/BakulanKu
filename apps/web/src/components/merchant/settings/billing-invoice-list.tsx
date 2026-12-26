'use client';

import { PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { Eye } from 'lucide-react';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { type InvoiceItem, STATUS_LABELS, CYCLE_LABELS, day } from './billing-shared';

type Paged = ReturnType<typeof useClientPagination<InvoiceItem>>;

export function BillingInvoiceList({ invoices, wide, paged, onSelect }: {
  invoices: InvoiceItem[];
  wide: boolean;
  paged: Paged;
  onSelect: (invoice: InvoiceItem) => void;
}) {
  return (
    <>
    {invoices.length === 0 ? (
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
            {paged.pageItems.map((invoice) => (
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
                    onClick={() => onSelect(invoice)}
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
        {paged.pageItems.map((invoice) => (
          <li key={invoice.id}>
            <button
              type="button"
              onClick={() => onSelect(invoice)}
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

    {invoices.length > 0 && (
      <TablePagination
        embedded
        page={paged.page}
        pageSize={paged.pageSize}
        totalPages={paged.totalPages}
        totalItems={paged.totalItems}
        startIndex={paged.startIndex}
        endIndex={paged.endIndex}
        onPageChange={paged.setPage}
        onPageSizeChange={paged.setPageSize}
      />
    )}
    </>
  );
}

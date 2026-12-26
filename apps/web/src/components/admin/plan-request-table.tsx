'use client';

import { PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { CheckCircle2, Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { REQUEST_STATUS_LABELS } from '@/lib/billing/plan-request';
import { type Item, CYCLE, time, initials, statusTone } from './plan-request-shared';

export function PlanRequestTable({ items, onInspect, onApprove }: {
  items: Item[];
  onInspect: (item: Item) => void;
  onApprove: (item: Item) => void;
}) {
  const headClass = 'px-4 py-3 text-xs font-semibold text-muted-foreground';

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Daftar permohonan paket</caption>
        <thead className="border-b bg-surface">
          <tr>
            <th scope="col" className={headClass}>Toko</th>
            <th scope="col" className={headClass}>Paket &amp; Siklus</th>
            <th scope="col" className={headClass}>Nominal</th>
            <th scope="col" className={headClass}>Bukti</th>
            <th scope="col" className={headClass}>Status</th>
            <th scope="col" className={headClass}>Diajukan</th>
            <th scope="col" className={`${headClass} text-right`}>Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {items.map((item) => (
            <tr key={item.id} className="transition-colors hover:bg-surface/80">
              <td className="px-4 py-3">
                <div className="flex items-center gap-3 font-bold">
                  <span
                    aria-hidden
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong"
                  >
                    {initials(item.storeName)}
                  </span>
                  <span className="truncate">{item.storeName}</span>
                </div>
              </td>
              <td className="px-4 py-3 text-sm font-semibold">
                {PLAN_LABELS[item.plan]} · {CYCLE[item.cycle]}
              </td>
              <td className="px-4 py-3 text-sm font-extrabold tabular-nums text-primary-strong">
                {formatRupiah(item.amount)}
              </td>
              <td className="px-4 py-3 text-sm text-muted-foreground">
                {item.proofs.length} berkas
              </td>
              <td className="px-4 py-3">
                <Badge tone={statusTone(item.status)}>{REQUEST_STATUS_LABELS[item.status]}</Badge>
              </td>
              <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                {time.format(new Date(item.createdAt))} WIB
              </td>
              <td className="px-4 py-3 text-right">
                <div className="inline-flex items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onInspect(item)}
                    className="gap-1.5 border border-border bg-card text-xs text-foreground hover:bg-surface"
                  >
                    <Eye className="size-3.5 text-primary-strong" aria-hidden="true" />
                    Periksa
                  </Button>
                  {item.status === 'menunggu_review' && (
                    <Button
                      type="button"
                      onClick={() => onApprove(item)}
                      className="gap-1.5 text-xs"
                    >
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      Setujui
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

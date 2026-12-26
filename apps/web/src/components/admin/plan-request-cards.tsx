'use client';

import { PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { CheckCircle2, ChevronRight, Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { REQUEST_STATUS_LABELS } from '@/lib/billing/plan-request';
import { type Item, CYCLE, time, statusTone } from './plan-request-shared';

export function PlanRequestCards({ items, onInspect, onApprove }: {
  items: Item[];
  onInspect: (item: Item) => void;
  onApprove: (item: Item) => void;
}) {
  return (
            <ul className="divide-y">
              {items.map((item) => (
                <li key={item.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-extrabold text-foreground">{item.storeName}</p>
                      <p className="text-xs text-muted-foreground">
                        {PLAN_LABELS[item.plan]} · {CYCLE[item.cycle]} · <strong className="tabular-nums text-primary-strong">{formatRupiah(item.amount)}</strong>
                      </p>
                    </div>
                    <Badge tone={statusTone(item.status)}>{REQUEST_STATUS_LABELS[item.status]}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Diajukan {time.format(new Date(item.createdAt))} WIB
                  </p>
                  {item.status === 'ditolak' && item.refusalReason && (
                    <p className="rounded-xl bg-surface px-3 py-2 text-xs text-muted-foreground">
                      Alasan: {item.refusalReason}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => onInspect(item)}
                      className="flex-1 gap-1.5 border border-border bg-card text-xs text-foreground hover:bg-surface"
                    >
                      <Eye className="size-3.5 text-primary-strong" aria-hidden="true" />
                      Periksa bukti
                      <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    </Button>
                    {item.status === 'menunggu_review' && (
                      <Button
                        type="button"
                        onClick={() => onApprove(item)}
                        className="flex-1 gap-1.5 text-xs"
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        Setujui
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
  );
}

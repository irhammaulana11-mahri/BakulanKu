import { formatRupiah, PLAN_LABELS } from '@bakulanku/shared';
import { Badge } from '@/components/ui/badge';
import { REQUEST_STATUS_LABELS } from '@/lib/billing/plan-request';
import { type Request, CYCLE_LABELS, when, TONES } from './plan-request-shared';

/** The last finished requests. */
export function PastRequests({ items }: { items: Request[] }) {
  return (
    <div className="space-y-3 border-t pt-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Riwayat Permohonan Sebelumnya</h3>
      <ul className="divide-y rounded-xl border border-border bg-surface/40">
        {items.map((item) => (
          <li key={item.id} className="space-y-1 p-3.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-foreground">
                {PLAN_LABELS[item.plan]} · {CYCLE_LABELS[item.cycle]} · <span className="tabular-nums">{formatRupiah(item.amount)}</span>
              </span>
              <Badge tone={TONES[item.status]}>{REQUEST_STATUS_LABELS[item.status]}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">{when.format(new Date(item.createdAt))}</p>
            {item.status === 'ditolak' && item.refusalReason && (
              <p className="text-xs font-medium text-destructive">Alasan: {item.refusalReason}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

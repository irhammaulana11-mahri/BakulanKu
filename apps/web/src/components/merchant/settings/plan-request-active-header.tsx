import { formatRupiah, PLAN_LABELS } from '@bakulanku/shared';
import { Badge } from '@/components/ui/badge';
import { REQUEST_STATUS_LABELS } from '@/lib/billing/plan-request';
import { type Request, CYCLE_LABELS, TONES } from './plan-request-shared';

/** The plan, cycle, amount and status of the open request. */
export function ActiveRequestHeader({ open }: { open: Request }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface/70 p-4">
      <div>
        <p className="text-xs font-semibold text-muted-foreground">Permohonan aktif</p>
        <p className="mt-0.5 text-base font-extrabold text-foreground">
          Paket {PLAN_LABELS[open.plan]} · {CYCLE_LABELS[open.cycle]}
        </p>
        <p className="text-sm font-extrabold tabular-nums text-primary-strong">{formatRupiah(open.amount)}</p>
      </div>
      <Badge tone={TONES[open.status]}>{REQUEST_STATUS_LABELS[open.status]}</Badge>
    </div>
  );
}

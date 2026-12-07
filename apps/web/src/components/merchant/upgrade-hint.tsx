import { PLAN_LABELS, lowestPlanWith, type Feature } from '@bakulanku/shared';
import { Sparkles } from 'lucide-react';

/** Friendly note in place of a feature the store's plan does not include. The API refuses it anyway. */
export function UpgradeHint({ feature, title, children }: { feature: Feature; title: string; children: string }) {
  return (
    <div className="flex gap-3 rounded-lg border border-dashed border-muted-foreground bg-muted p-3">
      <Sparkles aria-hidden className="mt-0.5 size-5 shrink-0 text-primary-strong" />
      <div>
        <p className="font-bold">{title}</p>
        <p className="text-sm text-muted-foreground">
          {children} Fitur ini ada di paket {PLAN_LABELS[lowestPlanWith(feature)]}. Naikkan paket di menu Lainnya.
        </p>
      </div>
    </div>
  );
}

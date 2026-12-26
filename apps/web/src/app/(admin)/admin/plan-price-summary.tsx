'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { CreditCard } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { type ResponseOf } from '@/lib/api';
import { lineKey, priceText, type PriceForm } from '@/lib/admin/billing';
import { CYCLE_LABELS } from '@/lib/admin/subscription-form';

type Prices = ResponseOf<'getPlanPrices'>;

export function PriceSummaryAside({ current, form, baselineForm, plans }: {
  current: Prices;
  form: PriceForm;
  baselineForm: PriceForm;
  plans: Prices['items'][number]['plan'][];
}) {
  return (
  <aside aria-label="Ringkasan harga berlaku" className="space-y-3 lg:sticky lg:top-6 lg:col-span-5">
    <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="flex items-center justify-between gap-2 border-b bg-surface/80 px-5 py-3">
        <div className="flex items-center gap-2">
          <CreditCard aria-hidden className="size-4 text-primary-strong" />
          <p className="text-xs font-semibold text-muted-foreground">Ringkasan Harga Berlaku</p>
        </div>
        <Badge tone="neutral">{plans.length} paket</Badge>
      </div>

      <div className="divide-y p-5">
        {plans.map((plan) => {
          const planItems = current.items.filter((item) => item.plan === plan);
          return (
            <div key={plan} className="py-3 first:pt-0 last:pb-0">
              <p className="mb-2 text-sm font-bold text-foreground">{PLAN_LABELS[plan]}</p>
              <dl className="grid grid-cols-2 gap-3">
                {planItems.map((line) => {
                  const key = lineKey(line.plan, line.cycle);
                  const changed = (form[key] ?? '') !== (baselineForm[key] ?? '');
                  return (
                    <div key={key} className="rounded-xl border border-border/70 bg-surface/50 px-3 py-2">
                      <dt className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                        <span>{CYCLE_LABELS[line.cycle]}</span>
                        {changed && <span className="font-bold text-primary-strong">Diubah</span>}
                      </dt>
                      <dd className="mt-0.5 text-sm font-extrabold tabular-nums text-foreground">
                        {priceText(line.amount)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          );
        })}
      </div>
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">
      Tagihan yang sudah terbit tidak berubah. Halaman harga untuk calon pedagang tidak ikut berubah karena diatur terpisah.
    </p>
  </aside>
  );
}

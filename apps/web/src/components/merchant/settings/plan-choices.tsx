import { formatRupiah, PLAN_LABELS } from '@bakulanku/shared';
import { Check } from 'lucide-react';
import { yearlySaving } from '@/lib/billing/plan-request';
import { cn } from '@/lib/utils';
import { type Data, CYCLE_LABELS } from './plan-request-shared';

/** The plan and cycle the owner can ask for. */
export function PlanChoices({ prices, choice, busy, onChoice }: { prices: Data['prices']; choice: string; busy: boolean; onChoice: (value: string) => void }) {
  return (
    <fieldset disabled={busy} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <legend className="sr-only">Pilih paket dan siklus langganan</legend>
      {prices.map((price) => {
        const value = `${price.plan}/${price.cycle}`;
        const selected = choice === value;
        const saving = price.cycle === 'tahunan' ? yearlySaving(prices, price.plan) : null;
        return (
          <label
            key={value}
            className={cn(
              'relative flex min-h-20 cursor-pointer items-center justify-between gap-3 rounded-2xl border p-4 transition-all has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
              selected
                ? 'border-primary bg-primary-soft/50 ring-1 ring-primary/25'
                : 'border-border bg-surface/40 hover:bg-surface',
            )}
          >
            <input
              type="radio"
              name="plan-choice"
              value={value}
              checked={selected}
              onChange={() => onChoice(value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                  selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40 bg-card',
                )}
              >
                {selected && <Check className="size-3" />}
              </span>
              <div>
                <p className="text-sm font-extrabold text-foreground">{PLAN_LABELS[price.plan]}</p>
                <p className="text-xs text-muted-foreground">{CYCLE_LABELS[price.cycle]}</p>
                {saving && (
                  <p className="mt-1 text-xs font-bold text-success-strong">
                    Hemat {formatRupiah(saving.amount)}{saving.freeMonths ? ` (setara ${saving.freeMonths} bulan gratis)` : ''}
                  </p>
                )}
              </div>
            </div>
            <span className="text-base font-extrabold tabular-nums text-primary-strong">
              {formatRupiah(price.amount)}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

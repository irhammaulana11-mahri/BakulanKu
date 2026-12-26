import { formatRupiah } from '@bakulanku/shared';
import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { PRICE_STEPS, TREND_LABELS, canStepPrice, checkPrice, priceTrend, setDraftPrice, stepDraft, type Drafts } from '@/lib/products/daily-prices';
import { formatRupiahInput, parseRupiahInput } from '@/lib/rupiah-input';
import { cn } from '@/lib/utils';
import { TREND_TONES, stepLabel, type Item } from './daily-price-shared';

export function PriceMobileRow({ item, draft, editable, onDrafts }: {
  item: Item;
  draft: { price: number | null; checked: boolean };
  editable: boolean;
  onDrafts: (update: (drafts: Drafts) => Drafts) => void;
}) {
  const trend = priceTrend(draft, item.previousPrice);
  const headingId = `harga-${item.productId}`;
  return (
    <li className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={headingId} className="font-bold break-words">{item.name}</h2>
          <p className="text-xs text-muted-foreground">
            {item.previousPrice === null ? 'Belum ada harga kemarin' : `Kemarin ${formatRupiah(item.previousPrice)}`} · per {item.unit}
          </p>
        </div>
        <Badge tone={TREND_TONES[trend]}>{TREND_LABELS[trend]}</Badge>
      </div>
      {editable ? (
        <>
          <div className="mt-3 flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-bold text-muted-foreground">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-label={`Harga ${item.name} hari ini, per ${item.unit}`}
                value={formatRupiahInput(draft.price)}
                placeholder="0"
                onChange={(event) => onDrafts((d) => setDraftPrice(d, item.productId, parseRupiahInput(event.target.value)))}
                className="min-h-12 w-full rounded-xl border border-border bg-card pr-3 pl-9 text-lg font-extrabold tabular-nums focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
            <button
              type="button"
              aria-label={`Harga ${item.name} sudah benar`}
              aria-pressed={draft.checked}
              onClick={() => onDrafts((d) => checkPrice(d, item.productId))}
              className={cn(
                'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                draft.checked
                  ? 'border-success bg-success text-success-foreground'
                  : 'border-border bg-surface text-success-strong hover:bg-success-soft',
              )}
            >
              <Check aria-hidden className="size-5" strokeWidth={2.5} />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {PRICE_STEPS.map((delta) => {
              const disabled = !canStepPrice(draft.price, delta);
              return (
                <button
                  key={delta}
                  type="button"
                  aria-label={`${stepLabel(delta)}: ${delta > 0 ? 'naikkan' : 'turunkan'} harga ${item.name} ${formatRupiah(Math.abs(delta))}`}
                  aria-disabled={disabled || undefined}
                  onClick={() => !disabled && onDrafts((d) => stepDraft(d, item.productId, delta))}
                  className="min-h-12 min-w-12 cursor-pointer rounded-xl border border-border bg-surface/60 text-xs font-bold tabular-nums hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
                >
                  {stepLabel(delta)}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <p className="mt-2 text-lg font-extrabold tabular-nums">{draft.price === null ? 'Belum ada harga' : formatRupiah(draft.price)}</p>
      )}
    </li>
  );
}

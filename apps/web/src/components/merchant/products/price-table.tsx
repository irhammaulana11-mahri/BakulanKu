import { formatRupiah } from '@bakulanku/shared';
import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { PRICE_STEPS, TREND_LABELS, canStepPrice, checkPrice, priceTrend, setDraftPrice, stepDraft, type Drafts } from '@/lib/products/daily-prices';
import { formatRupiahInput, parseRupiahInput } from '@/lib/rupiah-input';
import { cn } from '@/lib/utils';
import { TREND_TONES, stepLabel, type Item } from './daily-price-shared';

/** The price list as a table, for wide screens. */
export function PriceTable({ items, drafts, canEdit, onDrafts }: {
  items: Item[]; drafts: Drafts; canEdit: boolean; onDrafts: (update: (drafts: Drafts) => Drafts) => void;
}) {
  return (
  <div className="overflow-x-auto">
    <table className="w-full text-left">
      <caption className="sr-only">Daftar harga harian barang</caption>
      <thead className="border-b bg-surface">
        <tr>
          <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
          <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Harga Hari Ini</th>
          <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Status</th>
          {canEdit && (
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Cek</th>
          )}
        </tr>
      </thead>
      <tbody className="divide-y">
        {items.map((item) => {
          const draft = drafts[item.productId] ?? { price: item.price, checked: item.checkedToday };
          const trend = priceTrend(draft, item.previousPrice);
          return (
            <tr key={item.productId} className="transition-colors hover:bg-surface/80">
              <td className="px-4 py-3">
                <p className="font-bold text-foreground">{item.name}</p>
                <p className="text-xs text-muted-foreground">
                  {item.previousPrice === null ? 'Belum ada harga kemarin' : `Kemarin ${formatRupiah(item.previousPrice)}`} · per {item.unit}
                </p>
              </td>
              <td className="px-4 py-3">
                {canEdit ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-40">
                      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-bold text-muted-foreground">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        aria-label={`Harga ${item.name} hari ini, per ${item.unit}`}
                        value={formatRupiahInput(draft.price)}
                        placeholder="0"
                        onChange={(event) => onDrafts((d) => setDraftPrice(d, item.productId, parseRupiahInput(event.target.value)))}
                        className="min-h-12 w-full rounded-xl border border-border bg-card pr-3 pl-8 text-sm font-extrabold tabular-nums focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      {PRICE_STEPS.map((delta) => {
                        const disabled = !canStepPrice(draft.price, delta);
                        return (
                          <button
                            key={delta}
                            type="button"
                            aria-label={`${stepLabel(delta)}: ${delta > 0 ? 'naikkan' : 'turunkan'} harga ${item.name} ${formatRupiah(Math.abs(delta))}`}
                            aria-disabled={disabled || undefined}
                            onClick={() => !disabled && onDrafts((d) => stepDraft(d, item.productId, delta))}
                            className="min-h-12 min-w-12 cursor-pointer rounded-lg border border-border bg-surface/60 px-2 text-xs font-bold tabular-nums hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
                          >
                            {stepLabel(delta)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <span className="font-extrabold tabular-nums">
                    {draft.price === null ? 'Belum ada harga' : formatRupiah(draft.price)}
                  </span>
                )}
              </td>
              <td className="px-4 py-3 whitespace-nowrap">
                <Badge tone={TREND_TONES[trend]}>{TREND_LABELS[trend]}</Badge>
              </td>
              {canEdit && (
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    aria-label={`Harga ${item.name} sudah benar`}
                    aria-pressed={draft.checked}
                    onClick={() => onDrafts((d) => checkPrice(d, item.productId))}
                    className={cn(
                      'inline-flex size-10 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                      draft.checked
                        ? 'border-success bg-success text-success-foreground'
                        : 'border-border bg-surface text-success-strong hover:bg-success-soft',
                    )}
                  >
                    <Check aria-hidden className="size-4" strokeWidth={2.5} />
                  </button>
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
  );
}

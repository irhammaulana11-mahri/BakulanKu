'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Check, Clock } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import {
  PRICE_STEPS, TREND_LABELS, canStepPrice, changedPrices, checkPrice, checkedCount, initialDrafts, priceTrend,
  setDraftPrice, stepDraft, type DailyPriceList, type Drafts, type PriceTrend,
} from '@/lib/products/daily-prices';
import { formatRupiahInput, parseRupiahInput } from '@/lib/rupiah-input';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { PageHeader } from '../page-header';
import { useMerchantStore } from '../merchant-store';

const TREND_TONES: Record<PriceTrend, 'neutral' | 'warning' | 'success'> = {
  belum: 'neutral', naik: 'warning', turun: 'success', sama: 'success', dicek: 'success',
};

const stepLabel = (delta: number) => `${delta > 0 ? '+' : '−'}${Math.abs(delta) >= 1000 ? `${Math.abs(delta) / 1000}rb` : Math.abs(delta)}`;

/** "Senin, 7 Desember" for a plain date, without shifting it to another day. */
function dayLabel(date: string) {
  return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));
}

type Item = DailyPriceList['items'][number];

function PriceRow({ item, draft, editable, onDrafts }: {
  item: Item;
  draft: { price: number | null; checked: boolean };
  editable: boolean;
  onDrafts: (update: (drafts: Drafts) => Drafts) => void;
}) {
  const trend = priceTrend(draft, item.previousPrice);
  const headingId = `harga-${item.productId}`;
  return (
    <li className="rounded-lg border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={headingId} className="font-bold break-words">{item.name}</h2>
          <p className="text-sm text-muted-foreground">
            {item.previousPrice === null ? 'Belum ada harga kemarin' : `Kemarin ${formatRupiah(item.previousPrice)}`} · per {item.unit}
          </p>
        </div>
        <Badge tone={TREND_TONES[trend]}>{TREND_LABELS[trend]}</Badge>
      </div>
      {editable ? (
        <>
          <div className="mt-3 flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-bold text-muted-foreground">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-label={`Harga ${item.name} hari ini, per ${item.unit}`}
                value={formatRupiahInput(draft.price)}
                placeholder="0"
                onChange={(event) => onDrafts((d) => setDraftPrice(d, item.productId, parseRupiahInput(event.target.value)))}
                className="min-h-12 w-full rounded-lg border-2 border-muted-foreground bg-card pr-3 pl-10 text-xl font-extrabold tabular-nums focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
            <button
              type="button"
              aria-label={`Harga ${item.name} sudah benar`}
              aria-pressed={draft.checked}
              onClick={() => onDrafts((d) => checkPrice(d, item.productId))}
              className={cn(
                'inline-flex size-12 shrink-0 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                draft.checked ? 'bg-success text-success-foreground' : 'border-2 border-success bg-card text-success',
              )}
            >
              <Check aria-hidden className="size-6" strokeWidth={2.6} />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {PRICE_STEPS.map((delta) => {
              const disabled = !canStepPrice(draft.price, delta);
              return (
                <button
                  key={delta}
                  type="button"
                  // The name starts with the visible text, so voice control ("tap +1rb") works too.
                  aria-label={`${stepLabel(delta)}: ${delta > 0 ? 'naikkan' : 'turunkan'} harga ${item.name} ${formatRupiah(Math.abs(delta))}`}
                  aria-disabled={disabled || undefined}
                  onClick={() => !disabled && onDrafts((d) => stepDraft(d, item.productId, delta))}
                  className="min-h-12 rounded-lg border-2 border-muted-foreground bg-card font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:opacity-40"
                >
                  {stepLabel(delta)}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <p className="mt-2 text-xl font-extrabold tabular-nums">{draft.price === null ? 'Belum ada harga' : formatRupiah(draft.price)}</p>
      )}
    </li>
  );
}

export function DailyPricesScreen() {
  const { store, access } = useMerchantStore();
  const prices = useLoad((signal) => api.request('listDailyPrices', { params: { storeId: store.storeId }, signal }), store.storeId);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  useEffect(() => {
    if (prices.data) setDrafts(initialDrafts(prices.data));
  }, [prices.data]);

  const list = prices.data;
  const changes = list ? changedPrices(list, drafts) : [];
  const update = (fn: (d: Drafts) => Drafts) => {
    setSavedCount(null);
    setDrafts(fn);
  };

  async function save() {
    if (!list || changes.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await api.request('saveDailyPrices', { params: { storeId: store.storeId }, body: { items: changes } });
      prices.setData(result);
      setSavedCount(changes.length);
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  }

  let body;
  if (prices.error) body = <ErrorBlock error={prices.error} onRetry={prices.reload} retrying={prices.loading} />;
  else if (!list) body = <StatusBlock kind="loading" title="Memuat harga…" />;
  else if (list.items.length === 0) {
    body = (
      <StatusBlock
        kind="empty"
        title="Belum ada barang timbang atau satuan"
        description="Harga harian dipakai untuk barang seperti sayur, daging, atau kangkung per ikat. Barang kemasan memakai harga tetap."
        action={access.canEditProducts && <Button asChild><Link href="/pedagang/produk/baru">Tambah barang</Link></Button>}
      />
    );
  } else {
    body = (
      <>
        <p className="mb-3 flex items-center gap-2 rounded-lg bg-primary-soft p-3 font-semibold text-primary-strong">
          <Clock aria-hidden className="size-5 shrink-0" />
          <span aria-live="polite">{checkedCount(drafts)} dari {list.items.length} harga sudah dicek hari ini</span>
        </p>
        {!access.canEditProducts && (
          <p className="mb-3 text-sm text-muted-foreground">Anda hanya bisa melihat harga. Minta pemilik lapak memberi izin ubah harga.</p>
        )}
        <ul className="flex flex-col gap-3">
          {list.items.map((item) => (
            <PriceRow
              key={item.productId}
              item={item}
              draft={drafts[item.productId] ?? { price: item.price, checked: item.checkedToday }}
              editable={access.canEditProducts}
              onDrafts={update}
            />
          ))}
        </ul>
      </>
    );
  }

  return (
    <main className={cn('mx-auto max-w-md px-4', access.canEditProducts && list?.items.length ? 'pb-48' : 'pb-24')}>
      <PageHeader title="Harga hari ini" subtitle={list ? dayLabel(list.date) : undefined} backHref="/pedagang/produk" />
      {body}
      {access.canEditProducts && list && list.items.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 border-t bg-card">
          <div className="mx-auto flex max-w-md flex-col gap-2 px-4 py-3">
            {saveError !== null && <FieldError>{errorMessage(saveError)}</FieldError>}
            {savedCount !== null && changes.length === 0 && (
              <p role="status" className="flex items-center gap-1.5 text-sm font-semibold text-success-strong">
                <Check aria-hidden className="size-4" />{savedCount} harga tersimpan
              </p>
            )}
            <Button size="lg" onClick={save} loading={saving} disabled={changes.length === 0}>
              {changes.length === 0 ? 'Belum ada perubahan' : `Simpan ${changes.length} harga`}
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}

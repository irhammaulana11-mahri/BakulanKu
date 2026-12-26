'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Check, CheckCircle2, Clock, Search, Tags, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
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

function PriceMobileRow({ item, draft, editable, onDrafts }: {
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

export function DailyPricesScreen() {
  const { store, access } = useMerchantStore();
  const wide = useWide();
  const prices = useLoad((signal) => api.request('listDailyPrices', { params: { storeId: store.storeId }, signal }), store.storeId);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  useEffect(() => {
    if (prices.data) setDrafts(initialDrafts(prices.data));
  }, [prices.data]);

  const list = prices.data;
  const changes = list ? changedPrices(list, drafts) : [];
  const filteredItems = useMemo(() => {
    if (!list) return [];
    const needle = search.trim().toLowerCase();
    if (!needle) return list.items;
    return list.items.filter((item) => item.name.toLowerCase().includes(needle) || item.unit.toLowerCase().includes(needle));
  }, [list, search]);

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
    const checkedTotal = checkedCount(drafts);
    const uncheckedTotal = Math.max(0, list.items.length - checkedTotal);
    body = (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <AdminStatCard
            icon={Tags}
            label="Barang harian"
            value={list.items.length}
            hint="Barang timbang & satuan"
            tone="primary"
          />
          <AdminStatCard
            icon={CheckCircle2}
            label="Sudah dicek"
            value={checkedTotal}
            hint={`dari ${list.items.length} barang hari ini`}
            tone="success"
          />
          <AdminStatCard
            icon={Clock}
            label="Belum dicek"
            value={uncheckedTotal}
            hint={changes.length > 0 ? `${changes.length} harga siap disimpan` : 'Belum ada perubahan'}
            tone={uncheckedTotal > 0 ? 'warning' : 'neutral'}
          />
        </div>

        {!access.canEditProducts && (
          <p className="rounded-2xl border bg-surface/60 px-4 py-3 text-xs text-muted-foreground">
            Hanya lihat. Minta pemilik lapak memberi izin ubah harga.
          </p>
        )}

        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex flex-col gap-3 border-b bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <label htmlFor="daily-price-search" className="sr-only">Cari barang</label>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="daily-price-search"
                type="search"
                autoComplete="off"
                title="Cari nama barang atau satuan"
                placeholder="Cari nama barang atau satuan…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                >
                  <X aria-hidden className="size-4" />
                </button>
              )}
            </div>
            {access.canEditProducts && wide && (
              <Button onClick={save} loading={saving} disabled={changes.length === 0}>
                {changes.length === 0 ? 'Belum ada perubahan' : `Simpan ${changes.length} harga`}
              </Button>
            )}
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-4">
              <StatusBlock kind="empty" title="Barang tidak ditemukan" description="Coba kata pencarian yang lain." />
            </div>
          ) : wide ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <caption className="sr-only">Daftar harga harian barang</caption>
                <thead className="border-b bg-surface">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Harga Hari Ini</th>
                    <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Status</th>
                    {access.canEditProducts && (
                      <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Cek</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredItems.map((item) => {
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
                          {access.canEditProducts ? (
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
                                  onChange={(event) => update((d) => setDraftPrice(d, item.productId, parseRupiahInput(event.target.value)))}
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
                                      onClick={() => !disabled && update((d) => stepDraft(d, item.productId, delta))}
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
                        {access.canEditProducts && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              aria-label={`Harga ${item.name} sudah benar`}
                              aria-pressed={draft.checked}
                              onClick={() => update((d) => checkPrice(d, item.productId))}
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
          ) : (
            <ul className="divide-y">
              {filteredItems.map((item) => (
                <PriceMobileRow
                  key={item.productId}
                  item={item}
                  draft={drafts[item.productId] ?? { price: item.price, checked: item.checkedToday }}
                  editable={access.canEditProducts}
                  onDrafts={update}
                />
              ))}
            </ul>
          )}
        </div>

        {saveError !== null && <FieldError>{errorMessage(saveError)}</FieldError>}
      </div>
    );
  }

  return (
    <main className={cn('w-full', access.canEditProducts && list?.items.length ? 'pb-36 lg:pb-6' : 'pb-24 lg:pb-6')}>
      <NoticeBadge
        message={savedCount !== null && changes.length === 0 ? `${savedCount} harga hari ini tersimpan.` : undefined}
        onDismiss={() => setSavedCount(null)}
      />

      <PageHeader
        title="Harga hari ini"
        subtitle={list ? `Perbarui harga jual harian barang timbang dan satuan · ${dayLabel(list.date)}.` : 'Perbarui harga jual harian barang timbang dan satuan.'}
      />
      {body}

      {access.canEditProducts && list && list.items.length > 0 && !wide && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-card px-4 py-3 shadow-card">
          <Button className="w-full" size="lg" onClick={save} loading={saving} disabled={changes.length === 0}>
            {changes.length === 0 ? 'Belum ada perubahan' : `Simpan ${changes.length} harga`}
          </Button>
        </div>
      )}
    </main>
  );
}

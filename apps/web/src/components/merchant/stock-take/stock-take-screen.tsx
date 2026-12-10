'use client';

import { canUse } from '@bakulanku/shared';
import { useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { fetchAllProducts } from '@/lib/products/fetch';
import { storePlan } from '@/lib/merchant/access';
import { formatCashDate } from '@/lib/merchant/cash';
import { changedCounts, describeDifference, inBatches, type CountDraft, type StockTake } from '@/lib/merchant/stock-take';
import { useLoad } from '@/lib/use-load';

function Counting({ take, storeId, kinds, onChanged }: { take: StockTake; storeId: string; kinds: ReadonlyMap<string, boolean>; onChanged: (take: StockTake) => void }) {
  const [draft, setDraft] = useState<CountDraft>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [confirming, setConfirming] = useState(false);

  /** Saves what was typed, 100 at a time; returns the latest state or null if something failed. */
  async function save(): Promise<StockTake | null> {
    const { rows, errors: found } = changedCounts(take.lines, draft, kinds);
    setErrors(found);
    if (Object.keys(found).length) return null;
    if (rows.length === 0) return take;
    let latest = take;
    const saved = new Set<string>();
    try {
      for (const batch of inBatches(rows)) {
        latest = await api.request('countStockTake', { params: { storeId, stockTakeId: take.id }, body: { counts: batch } });
        batch.forEach((row) => saved.add(row.productId));
      }
    } catch (error) {
      setProblem(error);
      // What already reached the server is shown as saved, so a retry sends only the rest.
      if (saved.size > 0) {
        setDraft((prev) => Object.fromEntries(Object.entries(prev).filter(([productId]) => !saved.has(productId))));
        onChanged(latest);
      }
      return null;
    }
    setDraft({});
    if (latest !== take) onChanged(latest);
    return latest;
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    await action();
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Hitung barang di lapak, lalu isi jumlahnya. Yang dikosongkan dibiarkan seperti di catatan. {take.countedCount} dari {take.lineCount} barang sudah dihitung.
      </p>
      <ul className="flex flex-col gap-3">
        {take.lines.map((line) => (
          <li key={line.productId} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
            <div className="flex items-start justify-between gap-3">
              <p className="font-bold">{line.productName}</p>
              <p className="text-sm text-muted-foreground">Di catatan: {line.recorded.replace('.', ',')} {line.unit}</p>
            </div>
            <TextField
              label={`Jumlah ${line.productName} dihitung (${line.unit})`}
              inputMode="decimal"
              placeholder={line.counted === null ? 'Belum dihitung' : line.counted.replace('.', ',')}
              value={draft[line.productId] ?? ''}
              error={errors[line.productId]}
              onChange={(event) => { setDraft((prev) => ({ ...prev, [line.productId]: event.target.value })); setErrors((prev) => ({ ...prev, [line.productId]: '' })); }}
            />
            {line.counted !== null ? <p className="text-sm font-semibold">Tersimpan: {line.counted.replace('.', ',')} · {describeDifference(line.difference)}</p> : null}
          </li>
        ))}
      </ul>
      <div className="sticky bottom-20 flex flex-col gap-2 bg-background py-2">
        {problem ? <FormError message={errorMessage(problem)} /> : null}
        <Button type="button" size="lg" variant="outline" loading={busy} onClick={() => run(async () => { await save(); })}>Simpan hitungan</Button>
        <Button type="button" size="lg" loading={busy} onClick={() => run(async () => { if (await save()) setConfirming(true); })}>Selesaikan opname</Button>
      </div>
      <Sheet open={confirming} onOpenChange={(open) => !busy && setConfirming(open)} title="Selesaikan opname?"
        description="Stok barang yang sudah dihitung disesuaikan dengan hasil hitung. Setelah selesai, opname tidak bisa diubah lagi."
        footer={(
          <div className="flex flex-col gap-2">
          <Button type="button" size="lg" variant="outline" className="w-full" disabled={busy} onClick={() => setConfirming(false)}>Periksa lagi</Button>
          <Button type="button" size="lg" className="w-full" loading={busy} onClick={() => run(async () => {
            try {
              onChanged(await api.request('finishStockTake', { params: { storeId, stockTakeId: take.id } }));
              setConfirming(false);
            } catch (error) {
              setProblem(error);
              setConfirming(false);
            }
          })}>Ya, selesaikan</Button>
          </div>
        )}>
        <p className="text-base">{take.countedCount} barang akan disesuaikan, {take.lineCount - take.countedCount} barang dibiarkan.</p>
      </Sheet>
    </div>
  );
}

function Result({ take }: { take: StockTake }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">Selesai. Stok sudah disesuaikan dengan hasil hitung.</p>
      {take.countedCount === 0 ? <p className="text-sm font-semibold">Tidak ada barang yang dihitung, jadi stok tidak berubah.</p> : null}
      <ul className="flex flex-col gap-2">
        {take.lines.filter((line) => line.counted !== null).map((line) => (
          <li key={line.productId} className="flex items-start justify-between gap-3 rounded-lg border bg-card p-3">
            <span><span className="block font-bold">{line.productName}</span><span className="block text-sm text-muted-foreground">Catatan {line.recorded.replace('.', ',')} → hitung {line.counted!.replace('.', ',')} {line.unit}</span></span>
            <span className="font-bold">{describeDifference(line.adjustment)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StockTakeScreen() {
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('stok.opname');
  const inPlan = canUse('stock_opname', storePlan(store));
  const enabled = allowed && inPlan;
  const [openId, setOpenId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const list = useLoad((signal) => api.request('listStockTakes', { params: { storeId: store.storeId }, query: { limit: 20 }, signal }), enabled ? store.storeId : null);
  const products = useLoad((signal) => fetchAllProducts(store.storeId, signal), enabled ? `${store.storeId}:p` : null);
  const kinds = useMemo(() => new Map((products.data ?? []).map((p) => [p.id, p.kind === 'timbang'])), [products.data]);
  const running = list.data?.items.find((item) => item.status === 'berjalan');
  const shownId = openId ?? running?.id ?? null;
  const take = useLoad((signal) => api.request('getStockTake', { params: { storeId: store.storeId, stockTakeId: shownId! }, signal }), shownId ? `${store.storeId}:${shownId}` : null);

  async function start() {
    setStarting(true);
    setProblem(null);
    try {
      const created = await api.request('startStockTake', { params: { storeId: store.storeId }, body: {} });
      setOpenId(created.id);
      setProblem(null);
      list.reload();
    } catch (error) {
      setProblem(error);
    } finally {
      setStarting(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <PageHeader title="Stok opname" subtitle={store.name} backHref="/pedagang/lainnya" />
      {!allowed ? (
        <StatusBlock kind="empty" title="Hanya untuk pemilik" description="Stok opname dilakukan oleh pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="stock_opname" title="Stok opname">Cocokkan stok di catatan dengan hitungan di lapak.</UpgradeHint>
      ) : (
        <>
          {list.error ? <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} /> : null}
          {!list.data && !list.error ? <StatusBlock kind="loading" title="Memuat…" /> : null}
          {list.data && !running && !openId ? (
            <>
              <Button type="button" size="lg" loading={starting} onClick={start}>Mulai stok opname</Button>
              {problem ? <FormError message={errorMessage(problem)} /> : null}
              {list.data.items.length === 0 ? (
                <StatusBlock kind="empty" title="Belum ada stok opname" description="Hitung barang di lapak dan cocokkan dengan catatan. Selisihnya mengoreksi stok." />
              ) : (
                <ul className="flex flex-col gap-2">
                  {list.data.items.map((item) => (
                    <li key={item.id}>
                      <button type="button" onClick={() => setOpenId(item.id)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-ring">
                        <span className="font-bold">{formatCashDate(item.date)}</span>
                        <span className="text-sm text-muted-foreground">{item.countedCount} dari {item.lineCount} barang dihitung</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
          {shownId ? (
            <>
              {openId ? <Button type="button" variant="ghost" onClick={() => { setOpenId(null); list.reload(); }}>Kembali ke daftar</Button> : null}
              {take.error ? <ErrorBlock error={take.error} onRetry={take.reload} retrying={take.loading} /> : null}
              {take.data?.status === 'berjalan' ? (
                <Counting key={take.data.id} take={take.data} storeId={store.storeId} kinds={kinds} onChanged={(next) => { setOpenId(next.id); take.setData(next); list.reload(); }} />
              ) : null}
              {take.data?.status === 'selesai' ? <Result take={take.data} /> : null}
              {!take.data && !take.error ? <StatusBlock kind="loading" title="Memuat hitungan…" /> : null}
              {problem ? <FormError message={errorMessage(problem)} /> : null}
            </>
          ) : null}
        </>
      )}
    </main>
  );
}

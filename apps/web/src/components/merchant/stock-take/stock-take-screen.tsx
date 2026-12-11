'use client';

import { canUse } from '@bakulanku/shared';
import { ArrowLeft, ChevronRight, ClipboardCheck, Eye, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { fetchAllProducts } from '@/lib/products/fetch';
import { storePlan } from '@/lib/merchant/access';
import { formatCashDate } from '@/lib/merchant/cash';
import { changedCounts, describeDifference, inBatches, type CountDraft, type StockTake } from '@/lib/merchant/stock-take';
import { useLoad } from '@/lib/use-load';

function Counting({
  take,
  storeId,
  kinds,
  onChanged,
  onNotice,
}: {
  take: StockTake;
  storeId: string;
  kinds: ReadonlyMap<string, boolean>;
  onChanged: (take: StockTake) => void;
  onNotice: (msg: string) => void;
}) {
  const wide = useWide();
  const [draft, setDraft] = useState<CountDraft>({});
  const [search, setSearch] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [confirming, setConfirming] = useState(false);

  const filteredLines = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return take.lines;
    return take.lines.filter((line) => line.productName.toLowerCase().includes(needle));
  }, [take.lines, search]);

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
    <div className="space-y-4 pb-20 lg:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface/60 px-4 py-3 text-sm">
        <p className="flex items-center gap-2 font-semibold text-foreground">
          <ClipboardCheck aria-hidden className="size-4 shrink-0 text-primary-strong" />
          <span>
            {take.countedCount} dari {take.lineCount} barang sudah dihitung. Kosongkan jika sesuai catatan.
          </span>
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b bg-card p-4">
          <div className="w-full sm:max-w-xs">
            <TextField
              subtle
              label="Cari barang"
              type="search"
              placeholder="Nama barang…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {wide && (
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="ghost"
                loading={busy}
                onClick={() => run(async () => {
                  if (await save()) onNotice('Hitungan stok disimpan sementara.');
                })}
                className="border border-border bg-card text-foreground hover:bg-surface"
              >
                Simpan hitungan
              </Button>
              <Button
                type="button"
                loading={busy}
                onClick={() => run(async () => {
                  if (await save()) setConfirming(true);
                })}
              >
                Selesaikan opname
              </Button>
            </div>
          )}
        </div>

        {filteredLines.length === 0 ? (
          <div className="p-4">
            <StatusBlock kind="empty" title="Barang tidak ditemukan" description="Coba kata pencarian yang lain." />
          </div>
        ) : wide ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar hitung stok opname</caption>
              <thead className="border-b bg-surface">
                <tr>
                  <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Barang</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Di Catatan</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Hasil Hitung</th>
                  <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredLines.map((line) => (
                  <tr key={line.productId} className="transition-colors hover:bg-surface/80">
                    <td className="px-4 py-3 font-bold text-foreground">{line.productName}</td>
                    <td className="px-4 py-3 text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                      {line.recorded.replace('.', ',')} {line.unit}
                    </td>
                    <td className="px-4 py-3">
                      <div className="max-w-44 space-y-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Jumlah ${line.productName} (${line.unit})`}
                          placeholder={line.counted === null ? `0 ${line.unit}` : line.counted.replace('.', ',')}
                          value={draft[line.productId] ?? ''}
                          onChange={(event) => {
                            setDraft((prev) => ({ ...prev, [line.productId]: event.target.value }));
                            setErrors((prev) => ({ ...prev, [line.productId]: '' }));
                          }}
                          className="min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-bold tabular-nums placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring"
                        />
                        {errors[line.productId] && <FormError message={errors[line.productId]} />}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap">
                      {line.counted !== null ? (
                        <span>
                          {line.counted.replace('.', ',')} · {describeDifference(line.difference)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {filteredLines.map((line) => (
              <li key={line.productId} className="flex flex-col gap-2.5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold">{line.productName}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    Catatan: {line.recorded.replace('.', ',')} {line.unit}
                  </p>
                </div>
                <TextField
                  subtle
                  label={`Jumlah dihitung (${line.unit})`}
                  inputMode="decimal"
                  placeholder={line.counted === null ? 'Belum dihitung' : line.counted.replace('.', ',')}
                  value={draft[line.productId] ?? ''}
                  error={errors[line.productId]}
                  onChange={(event) => {
                    setDraft((prev) => ({ ...prev, [line.productId]: event.target.value }));
                    setErrors((prev) => ({ ...prev, [line.productId]: '' }));
                  }}
                />
                {line.counted !== null ? (
                  <p className="text-xs font-semibold text-foreground">
                    Tersimpan: {line.counted.replace('.', ',')} · {describeDifference(line.difference)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {problem ? <FormError message={errorMessage(problem)} /> : null}

      {!wide && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-card px-4 py-3 shadow-card">
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="ghost"
              loading={busy}
              onClick={() => run(async () => {
                if (await save()) onNotice('Hitungan disimpan.');
              })}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              Simpan hitungan
            </Button>
            <Button
              type="button"
              loading={busy}
              onClick={() => run(async () => {
                if (await save()) setConfirming(true);
              })}
            >
              Selesaikan opname
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title="Selesaikan stok opname?"
        description={`${take.countedCount} barang akan disesuaikan dengan hasil hitung, dan ${take.lineCount - take.countedCount} barang dibiarkan. Setelah selesai, opname tidak bisa diubah lagi.`}
        confirmLabel="Ya, selesaikan"
        cancelLabel="Periksa lagi"
        loading={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void run(async () => {
          try {
            onChanged(await api.request('finishStockTake', { params: { storeId, stockTakeId: take.id } }));
            onNotice('Stok opname selesai dan stok telah disesuaikan.');
            setConfirming(false);
          } catch (error) {
            setProblem(error);
            setConfirming(false);
          }
        })}
      />
    </div>
  );
}

function Result({ take }: { take: StockTake }) {
  const wide = useWide();
  const counted = take.lines.filter((line) => line.counted !== null);

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-5 py-4">
        <div>
          <h2 className="text-base font-extrabold">Hasil Stok Opname · {formatCashDate(take.date)}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Stok sudah disesuaikan dengan hasil hitung ({take.countedCount} barang dihitung).
          </p>
        </div>
        <Badge tone="success">Selesai</Badge>
      </div>

      {counted.length === 0 ? (
        <div className="p-5">
          <StatusBlock kind="empty" title="Tidak ada barang yang dihitung" description="Stok tidak mengalami perubahan." />
        </div>
      ) : wide ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Hasil penyesuaian stok opname</caption>
            <thead className="border-b bg-surface">
              <tr>
                <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Barang</th>
                <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Catatan</th>
                <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Hasil Hitung</th>
                <th scope="col" className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Penyesuaian</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {counted.map((line) => (
                <tr key={line.productId} className="transition-colors hover:bg-surface/80">
                  <td className="px-5 py-3 font-bold text-foreground">{line.productName}</td>
                  <td className="px-5 py-3 text-sm tabular-nums text-muted-foreground">
                    {line.recorded.replace('.', ',')} {line.unit}
                  </td>
                  <td className="px-5 py-3 text-sm font-semibold tabular-nums">
                    {line.counted!.replace('.', ',')} {line.unit}
                  </td>
                  <td className="px-5 py-3 text-right text-sm font-bold tabular-nums">
                    {describeDifference(line.adjustment)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="divide-y">
          {counted.map((line) => (
            <li key={line.productId} className="flex items-start justify-between gap-3 p-4">
              <span>
                <span className="block font-bold">{line.productName}</span>
                <span className="block text-xs text-muted-foreground">
                  Catatan {line.recorded.replace('.', ',')} → hitung {line.counted!.replace('.', ',')} {line.unit}
                </span>
              </span>
              <span className="text-sm font-bold tabular-nums">{describeDifference(line.adjustment)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function StockTakeScreen() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const allowed = store.permissions.includes('stok.opname');
  const inPlan = canUse('stock_opname', storePlan(store));
  const enabled = allowed && inPlan;
  const [openId, setOpenId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [notice, setNotice] = useState('');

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
      setNotice('Sesi stok opname baru dimulai.');
      list.reload();
    } catch (error) {
      setProblem(error);
    } finally {
      setStarting(false);
    }
  }

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PageHeader
        title="Stok opname"
        subtitle={`Cocokkan stok di catatan dengan jumlah fisik di ${store.name}.`}
        backHref="/pedagang/lainnya"
        action={enabled && list.data && !running && !openId ? (
          <Button type="button" loading={starting} onClick={start} className="gap-1.5">
            <Plus aria-hidden className="size-4" />
            Mulai stok opname
          </Button>
        ) : undefined}
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Hanya untuk pemilik" description="Stok opname dilakukan oleh pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="stock_opname" title="Stok opname">Cocokkan stok di catatan dengan hitungan di lapak.</UpgradeHint>
      ) : (
        <>
          {list.error ? <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} /> : null}
          {!list.data && !list.error ? <StatusBlock kind="loading" title="Memuat…" /> : null}
          {list.data && !running && !openId ? (
            <div className="space-y-4">
              {problem ? <FormError message={errorMessage(problem)} /> : null}
              <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
                <div className="border-b bg-card px-5 py-4">
                  <h2 className="text-base font-extrabold">Riwayat Stok Opname</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Pilih tanggal untuk melihat hasil penyesuaian stok.
                  </p>
                </div>

                {list.data.items.length === 0 ? (
                  <div className="p-5">
                    <StatusBlock
                      kind="empty"
                      title="Belum ada stok opname"
                      description="Hitung barang di lapak dan cocokkan dengan catatan. Selisihnya mengoreksi stok."
                    />
                  </div>
                ) : wide ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <caption className="sr-only">Riwayat stok opname</caption>
                      <thead className="border-b bg-surface">
                        <tr>
                          <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Tanggal</th>
                          <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Progres</th>
                          <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Status</th>
                          <th scope="col" className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {list.data.items.map((item) => (
                          <tr key={item.id} className="transition-colors hover:bg-surface/80">
                            <td className="px-5 py-3 font-bold">{formatCashDate(item.date)}</td>
                            <td className="px-5 py-3 text-sm tabular-nums text-muted-foreground">
                              {item.countedCount} dari {item.lineCount} barang dihitung
                            </td>
                            <td className="px-5 py-3">
                              <Badge tone={item.status === 'selesai' ? 'success' : 'warning'}>
                                {item.status === 'selesai' ? 'Selesai' : 'Berjalan'}
                              </Badge>
                            </td>
                            <td className="px-5 py-3 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Lihat stok opname ${formatCashDate(item.date)}`}
                                title="Lihat hasil"
                                onClick={() => setOpenId(item.id)}
                              >
                                <Eye aria-hidden className="size-4" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <ul className="divide-y">
                    {list.data.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setOpenId(item.id)}
                          className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 p-4 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <span>
                            <span className="block font-bold">{formatCashDate(item.date)}</span>
                            <span className="block text-xs text-muted-foreground">
                              {item.countedCount} dari {item.lineCount} barang dihitung
                            </span>
                          </span>
                          <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}

          {shownId ? (
            <div className="space-y-4">
              {openId ? (
                <div>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setOpenId(null);
                      list.reload();
                    }}
                    className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
                  >
                    <ArrowLeft aria-hidden className="size-4" />
                    Kembali ke daftar
                  </Button>
                </div>
              ) : null}
              {take.error ? <ErrorBlock error={take.error} onRetry={take.reload} retrying={take.loading} /> : null}
              {take.data?.status === 'berjalan' ? (
                <Counting
                  key={take.data.id}
                  take={take.data}
                  storeId={store.storeId}
                  kinds={kinds}
                  onNotice={setNotice}
                  onChanged={(next) => {
                    setOpenId(next.id);
                    take.setData(next);
                    list.reload();
                  }}
                />
              ) : null}
              {take.data?.status === 'selesai' ? <Result take={take.data} /> : null}
              {!take.data && !take.error ? <StatusBlock kind="loading" title="Memuat hitungan…" /> : null}
              {problem ? <FormError message={errorMessage(problem)} /> : null}
            </div>
          ) : null}
        </>
      )}
    </main>
  );
}

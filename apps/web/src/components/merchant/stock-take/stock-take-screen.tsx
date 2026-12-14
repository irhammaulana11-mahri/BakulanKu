'use client';

import { canUse } from '@bakulanku/shared';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Eye,
  Package,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { formatCashDate } from '@/lib/merchant/cash';
import { changedCounts, describeDifference, inBatches, type CountDraft, type StockTake } from '@/lib/merchant/stock-take';
import { fetchAllProducts } from '@/lib/products/fetch';
import { useLoad } from '@/lib/use-load';

type CountFilter = 'semua' | 'belum' | 'sudah' | 'selisih';
type HistoryFilter = 'semua' | 'selesai' | 'berjalan';

function diffTone(difference: string | null): 'neutral' | 'success' | 'warning' {
  if (difference === null) return 'neutral';
  if (/^-?0(\.0+)?$/.test(difference)) return 'success';
  return 'warning';
}

function Counting({
  take,
  storeId,
  kinds,
  onChanged,
  onFinished,
  onNotice,
}: {
  take: StockTake;
  storeId: string;
  kinds: ReadonlyMap<string, boolean>;
  onChanged: (take: StockTake) => void;
  onFinished: (take: StockTake) => void;
  onNotice: (msg: string) => void;
}) {
  const wide = useWide();
  const [draft, setDraft] = useState<CountDraft>({});
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CountFilter>('semua');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [confirming, setConfirming] = useState(false);

  const counts = useMemo(() => {
    const belum = take.lines.filter((l) => l.counted === null).length;
    const sudah = take.lines.length - belum;
    const selisih = take.lines.filter((l) => l.difference !== null && !/^-?0(\.0+)?$/.test(l.difference)).length;
    return { semua: take.lines.length, belum, sudah, selisih };
  }, [take.lines]);

  const filteredLines = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return take.lines.filter((line) => {
      if (needle && !line.productName.toLowerCase().includes(needle)) return false;
      if (filter === 'belum') return line.counted === null;
      if (filter === 'sudah') return line.counted !== null;
      if (filter === 'selisih') return line.difference !== null && !/^-?0(\.0+)?$/.test(line.difference);
      return true;
    });
  }, [take.lines, search, filter]);

  const pagedLines = useClientPagination(filteredLines, 20);
  const progressPct = take.lineCount > 0 ? Math.round((take.countedCount / take.lineCount) * 100) : 0;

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
    <div className="space-y-4 pb-24 lg:pb-0">
      {/* Progress Overview Card */}
      <section aria-labelledby="sesi-opname-aktif" className="rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <ClipboardCheck aria-hidden className="size-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="sesi-opname-aktif" className="text-base font-extrabold">
                  Sesi Opname · {formatCashDate(take.date)}
                </h2>
                <Badge tone="warning">Berjalan</Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {take.countedCount} dari {take.lineCount} barang sudah dihitung ({progressPct}%). Kosongkan bila stok sesuai catatan.
              </p>
            </div>
          </div>

          <AdminTabs<CountFilter>
            ariaLabel="Filter status hitung barang"
            value={filter}
            onChange={(next) => {
              setFilter(next);
              pagedLines.setPage(1);
            }}
            items={[
              { id: 'semua', label: 'Semua', badge: counts.semua },
              { id: 'belum', label: 'Belum dihitung', badge: counts.belum },
              { id: 'sudah', label: 'Sudah dihitung', badge: counts.sudah },
              { id: 'selisih', label: 'Ada selisih', badge: counts.selisih },
            ]}
          />
        </div>

        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-surface" aria-hidden>
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${Math.max(progressPct > 0 ? 4 : 0, progressPct)}%` }}
          />
        </div>
      </section>

      {/* Main Counting Table / List */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-col gap-3 border-b bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <label htmlFor="opname-search" className="sr-only">Cari barang</label>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="opname-search"
              type="search"
              autoComplete="off"
              title="Cari nama barang"
              placeholder="Ketik nama barang…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                pagedLines.setPage(1);
              }}
              className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => { setSearch(''); pagedLines.setPage(1); }}
                aria-label="Hapus pencarian"
                className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>
          {wide && (
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                loading={busy}
                onClick={() => run(async () => {
                  if (await save()) onNotice('Hitungan stok disimpan sementara.');
                })}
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
          <div className="p-5">
            <StatusBlock
              kind="empty"
              title="Tidak ada barang yang cocok"
              description="Coba ubah kata pencarian atau pilih tab filter yang lain."
            />
          </div>
        ) : wide ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar hitung stok opname</caption>
              <thead className="border-b bg-surface">
                <tr>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Di Catatan</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Hasil Hitung</th>
                  <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pagedLines.pageItems.map((line) => (
                  <tr key={line.productId} className="transition-colors hover:bg-surface/80">
                    <td className="px-4 py-3 font-bold text-foreground">{line.productName}</td>
                    <td className="px-4 py-3 text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                      {line.recorded.replace('.', ',')} {line.unit}
                    </td>
                    <td className="px-4 py-3">
                      <div className="max-w-48 space-y-1">
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Jumlah ${line.productName} (${line.unit})`}
                            placeholder={line.counted === null ? '0' : line.counted.replace('.', ',')}
                            value={draft[line.productId] ?? ''}
                            onChange={(event) => {
                              setDraft((prev) => ({ ...prev, [line.productId]: event.target.value }));
                              setErrors((prev) => ({ ...prev, [line.productId]: '' }));
                            }}
                            className="min-h-10 w-full rounded-xl border border-border bg-card py-1.5 pl-3 pr-14 text-sm font-bold tabular-nums placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-1 focus-visible:outline-ring"
                          />
                          <span className="pointer-events-none absolute right-3 text-xs font-semibold text-muted-foreground">
                            {line.unit}
                          </span>
                        </div>
                        {errors[line.productId] && <FormError message={errors[line.productId]} />}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Badge tone={diffTone(line.difference)}>
                        {describeDifference(line.difference)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {pagedLines.pageItems.map((line) => (
              <li key={line.productId} className="flex flex-col gap-2.5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-foreground">{line.productName}</p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      Di catatan: {line.recorded.replace('.', ',')} {line.unit}
                    </p>
                  </div>
                  <Badge tone={diffTone(line.difference)}>
                    {describeDifference(line.difference)}
                  </Badge>
                </div>
                <TextField
                  subtle
                  label={`Hasil hitung (${line.unit})`}
                  inputMode="decimal"
                  placeholder={line.counted === null ? `Belum dihitung (${line.unit})` : line.counted.replace('.', ',')}
                  value={draft[line.productId] ?? ''}
                  error={errors[line.productId]}
                  onChange={(event) => {
                    setDraft((prev) => ({ ...prev, [line.productId]: event.target.value }));
                    setErrors((prev) => ({ ...prev, [line.productId]: '' }));
                  }}
                />
              </li>
            ))}
          </ul>
        )}

        {filteredLines.length > 0 && (
          <TablePagination
            embedded
            page={pagedLines.page}
            pageSize={pagedLines.pageSize}
            totalPages={pagedLines.totalPages}
            totalItems={pagedLines.totalItems}
            startIndex={pagedLines.startIndex}
            endIndex={pagedLines.endIndex}
            onPageChange={pagedLines.setPage}
            onPageSizeChange={pagedLines.setPageSize}
          />
        )}
      </div>

      {problem ? <FormError message={errorMessage(problem)} /> : null}

      {!wide && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-card/95 px-4 py-3 shadow-card backdrop-blur">
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="outline"
              loading={busy}
              onClick={() => run(async () => {
                if (await save()) onNotice('Hitungan disimpan.');
              })}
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
            const finished = await api.request('finishStockTake', { params: { storeId, stockTakeId: take.id } });
            onNotice('Stok opname selesai dan stok telah disesuaikan.');
            setConfirming(false);
            onFinished(finished);
          } catch (error) {
            setProblem(error);
            setConfirming(false);
          }
        })}
      />
    </div>
  );
}

function ResultDrawer({
  open,
  onOpenChange,
  take,
  loading,
  error,
  onRetry,
  retrying,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  take: StockTake | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  retrying: boolean;
}) {
  const [search, setSearch] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(false);

  const counted = useMemo(() => (take ? take.lines.filter((line) => line.counted !== null) : []), [take]);
  const adjusted = useMemo(
    () => counted.filter((line) => line.adjustment !== null && !/^-?0(\.0+)?$/.test(line.adjustment)),
    [counted],
  );
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return counted.filter((line) => {
      if (onlyDiff && (line.adjustment === null || /^-?0(\.0+)?$/.test(line.adjustment))) return false;
      if (needle && !line.productName.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [counted, search, onlyDiff]);

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={take ? `Hasil Opname · ${formatCashDate(take.date)}` : 'Detail Stok Opname'}
      subtitle={take ? `${take.countedCount} dari ${take.lineCount} barang dihitung` : 'Memuat ringkasan hasil opname'}
      footer={(
        <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
          Tutup
        </Button>
      )}
    >
      {error ? (
        <ErrorBlock error={error} onRetry={onRetry} retrying={retrying} />
      ) : loading || !take ? (
        <StatusBlock kind="loading" title="Memuat hasil opname…" />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border bg-surface p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Dihitung</p>
              <p className="mt-0.5 text-base font-extrabold tabular-nums">{counted.length}</p>
            </div>
            <div className="rounded-xl border bg-surface p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Sesuai</p>
              <p className="mt-0.5 text-base font-extrabold tabular-nums text-success-strong">
                {counted.length - adjusted.length}
              </p>
            </div>
            <div className="rounded-xl border bg-surface p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Selisih</p>
              <p className="mt-0.5 text-base font-extrabold tabular-nums text-primary-strong">{adjusted.length}</p>
            </div>
          </div>

          {counted.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <label htmlFor="opname-confirm-search" className="sr-only">Cari barang</label>
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="opname-confirm-search"
                  type="search"
                  autoComplete="off"
                  title="Filter nama barang"
                  placeholder="Filter nama barang…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Hapus pencarian"
                    className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                )}
              </div>
              {adjusted.length > 0 && (
                <Button
                  type="button"
                  variant={onlyDiff ? 'default' : 'outline'}
                  onClick={() => setOnlyDiff((prev) => !prev)}
                  className="shrink-0"
                >
                  Hanya selisih ({adjusted.length})
                </Button>
              )}
            </div>
          )}

          {counted.length === 0 ? (
            <StatusBlock kind="empty" title="Tidak ada barang yang dihitung" description="Stok tidak mengalami perubahan." />
          ) : visible.length === 0 ? (
            <StatusBlock kind="empty" title="Barang tidak ditemukan" description="Coba ubah kata pencarian atau matikan filter selisih." />
          ) : (
            <div className="overflow-hidden rounded-xl border bg-card">
              <ul className="divide-y">
                {visible.map((line) => (
                  <li key={line.productId} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-foreground">{line.productName}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        Catatan {line.recorded.replace('.', ',')} → Hitung {line.counted!.replace('.', ',')} {line.unit}
                      </p>
                    </div>
                    <Badge tone={diffTone(line.adjustment)} className="shrink-0">
                      {describeDifference(line.adjustment)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </PreviewDrawer>
  );
}

export function StockTakeScreen() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const allowed = store.permissions.includes('stok.opname');
  const inPlan = canUse('stock_opname', storePlan(store));
  const enabled = allowed && inPlan;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('semua');
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [notice, setNotice] = useState('');

  const list = useLoad(
    (signal) => api.request('listStockTakes', { params: { storeId: store.storeId }, query: { limit: 50 }, signal }),
    enabled ? store.storeId : null,
  );
  const products = useLoad((signal) => fetchAllProducts(store.storeId, signal), enabled ? `${store.storeId}:p` : null);
  const kinds = useMemo(() => new Map((products.data ?? []).map((p) => [p.id, p.kind === 'timbang'])), [products.data]);

  const items = useMemo(() => list.data?.items ?? [], [list.data?.items]);
  const running = items.find((item) => item.status === 'berjalan');
  const shownCountingId = activeId ?? running?.id ?? null;

  const take = useLoad(
    (signal) => api.request('getStockTake', { params: { storeId: store.storeId, stockTakeId: shownCountingId! }, signal }),
    shownCountingId ? `${store.storeId}:${shownCountingId}` : null,
  );
  const previewTake = useLoad(
    (signal) => api.request('getStockTake', { params: { storeId: store.storeId, stockTakeId: previewId! }, signal }),
    previewId ? `${store.storeId}:preview:${previewId}` : null,
  );

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'semua') return items;
    return items.filter((item) => item.status === historyFilter);
  }, [items, historyFilter]);
  const pagedHistory = useClientPagination(filteredHistory, 10);

  const finishedCount = items.filter((item) => item.status === 'selesai').length;
  const latestItem = items[0];

  async function start() {
    setStarting(true);
    setProblem(null);
    try {
      const created = await api.request('startStockTake', { params: { storeId: store.storeId }, body: {} });
      setActiveId(created.id);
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
        action={enabled && list.data && !shownCountingId ? (
          <Button type="button" loading={starting} onClick={start} className="gap-1.5">
            <Plus aria-hidden className="size-4" />
            Mulai stok opname
          </Button>
        ) : shownCountingId && activeId ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setActiveId(null);
              list.reload();
            }}
            className="gap-1.5"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Riwayat opname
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

          {list.data && !shownCountingId ? (
            <div className="space-y-5">
              {problem ? <FormError message={errorMessage(problem)} /> : null}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <AdminStatCard
                  icon={ClipboardCheck}
                  label="Total sesi"
                  value={items.length}
                  hint="Riwayat pemeriksaan stok"
                  tone="primary"
                  active={historyFilter === 'semua'}
                  onClick={() => { setHistoryFilter('semua'); pagedHistory.setPage(1); }}
                />
                <AdminStatCard
                  icon={CheckCircle2}
                  label="Opname selesai"
                  value={finishedCount}
                  hint="Stok sudah disesuaikan"
                  tone="success"
                  active={historyFilter === 'selesai'}
                  onClick={() => { setHistoryFilter('selesai'); pagedHistory.setPage(1); }}
                />
                <AdminStatCard
                  icon={latestItem ? CalendarDays : Clock}
                  label="Terakhir opname"
                  value={latestItem ? formatCashDate(latestItem.date) : 'Belum ada'}
                  hint={latestItem ? `${latestItem.countedCount} dari ${latestItem.lineCount} barang` : 'Mulai sesi pertama Anda'}
                  tone="neutral"
                />
              </div>

              <section aria-labelledby="riwayat-opname" className="overflow-hidden rounded-2xl border bg-card shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-4">
                  <div>
                    <h2 id="riwayat-opname" className="text-base font-extrabold">Riwayat Stok Opname</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Pilih sesi untuk melihat hasil penyesuaian stok atau melanjutkan hitungan.
                    </p>
                  </div>
                  <AdminTabs<HistoryFilter>
                    ariaLabel="Filter riwayat stok opname"
                    value={historyFilter}
                    onChange={(next) => {
                      setHistoryFilter(next);
                      pagedHistory.setPage(1);
                    }}
                    items={[
                      { id: 'semua', label: 'Semua', badge: items.length },
                      { id: 'selesai', label: 'Selesai', badge: finishedCount },
                      { id: 'berjalan', label: 'Berjalan', badge: items.length - finishedCount },
                    ]}
                  />
                </div>

                {filteredHistory.length === 0 ? (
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
                          <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Tanggal</th>
                          <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Progres Hitung</th>
                          <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Status</th>
                          <th scope="col" className="px-5 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {pagedHistory.pageItems.map((item) => {
                          const pct = item.lineCount > 0 ? Math.round((item.countedCount / item.lineCount) * 100) : 0;
                          return (
                            <tr key={item.id} className="transition-colors hover:bg-surface/80">
                              <td className="px-5 py-3 font-bold text-foreground">{formatCashDate(item.date)}</td>
                              <td className="px-5 py-3">
                                <div className="flex max-w-56 items-center gap-3">
                                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface" aria-hidden>
                                    <div
                                      className={item.status === 'selesai' ? 'h-full rounded-full bg-success' : 'h-full rounded-full bg-primary'}
                                      style={{ width: `${Math.max(pct > 0 ? 6 : 0, pct)}%` }}
                                    />
                                  </div>
                                  <span className="text-xs font-semibold tabular-nums text-muted-foreground whitespace-nowrap">
                                    {item.countedCount}/{item.lineCount}
                                  </span>
                                </div>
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
                                  title={item.status === 'selesai' ? 'Lihat hasil' : 'Lanjutkan hitung'}
                                  onClick={() => {
                                    if (item.status === 'berjalan') {
                                      setActiveId(item.id);
                                    } else {
                                      setPreviewId(item.id);
                                    }
                                  }}
                                >
                                  <Eye aria-hidden className="size-4" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <ul className="divide-y">
                    {pagedHistory.pageItems.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (item.status === 'berjalan') {
                              setActiveId(item.id);
                            } else {
                              setPreviewId(item.id);
                            }
                          }}
                          className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 p-4 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold">{formatCashDate(item.date)}</span>
                              <Badge tone={item.status === 'selesai' ? 'success' : 'warning'}>
                                {item.status === 'selesai' ? 'Selesai' : 'Berjalan'}
                              </Badge>
                            </div>
                            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Package aria-hidden className="size-3.5" />
                              {item.countedCount} dari {item.lineCount} barang dihitung
                            </span>
                          </div>
                          <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {filteredHistory.length > 0 && (
                  <TablePagination
                    embedded
                    page={pagedHistory.page}
                    pageSize={pagedHistory.pageSize}
                    totalPages={pagedHistory.totalPages}
                    totalItems={pagedHistory.totalItems}
                    startIndex={pagedHistory.startIndex}
                    endIndex={pagedHistory.endIndex}
                    onPageChange={pagedHistory.setPage}
                    onPageSizeChange={pagedHistory.setPageSize}
                  />
                )}
              </section>
            </div>
          ) : null}

          {shownCountingId ? (
            <div className="space-y-4">
              {take.error ? <ErrorBlock error={take.error} onRetry={take.reload} retrying={take.loading} /> : null}
              {take.data?.status === 'berjalan' ? (
                <Counting
                  key={take.data.id}
                  take={take.data}
                  storeId={store.storeId}
                  kinds={kinds}
                  onNotice={setNotice}
                  onChanged={(next) => {
                    setActiveId(next.id);
                    take.setData(next);
                    list.reload();
                  }}
                  onFinished={(finished) => {
                    setActiveId(null);
                    setPreviewId(finished.id);
                    list.reload();
                  }}
                />
              ) : null}
              {!take.data && !take.error ? <StatusBlock kind="loading" title="Memuat hitungan…" /> : null}
              {problem ? <FormError message={errorMessage(problem)} /> : null}
            </div>
          ) : null}

          <ResultDrawer
            open={previewId !== null}
            onOpenChange={(next) => !next && setPreviewId(null)}
            take={previewTake.data}
            loading={previewTake.loading}
            error={previewTake.error}
            onRetry={previewTake.reload}
            retrying={previewTake.loading}
          />
        </>
      )}
    </main>
  );
}

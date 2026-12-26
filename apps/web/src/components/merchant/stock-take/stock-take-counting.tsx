'use client';

import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { changedCounts, inBatches, type CountDraft, type StockTake } from '@/lib/merchant/stock-take';
import { StockTakeCountCards, StockTakeCountTable } from './stock-take-count-lines';
import { StockTakeProgress } from './stock-take-progress';
import type { CountFilter } from './stock-take-shared';

/** A running count: type what was counted, save it in batches, and finish to adjust the stock. */
export function Counting({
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

  function setCount(productId: string, value: string) {
    setDraft((prev) => ({ ...prev, [productId]: value }));
    setErrors((prev) => ({ ...prev, [productId]: '' }));
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    await action();
    setBusy(false);
  }

  return (
    <div className="space-y-4 pb-24 lg:pb-0">
      <StockTakeProgress
        take={take}
        progressPct={progressPct}
        filter={filter}
        counts={counts}
        onFilter={(next) => {
          setFilter(next);
          pagedLines.setPage(1);
        }}
      />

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
          <StockTakeCountTable lines={pagedLines.pageItems} draft={draft} errors={errors} onDraft={setCount} />
        ) : (
          <StockTakeCountCards lines={pagedLines.pageItems} draft={draft} errors={errors} onDraft={setCount} />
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

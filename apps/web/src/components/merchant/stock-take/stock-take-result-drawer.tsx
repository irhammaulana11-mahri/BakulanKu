'use client';

import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { formatCashDate } from '@/lib/merchant/cash';
import { describeDifference, type StockTake } from '@/lib/merchant/stock-take';
import { diffTone } from './stock-take-shared';

/** The result of a finished count: how many matched, which did not, and by how much. */
export function ResultDrawer({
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

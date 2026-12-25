'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { differenceLabel, nonCashLabel, shiftTime } from '@/lib/pos/shift';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { CashSubnav } from './cash-subnav';

type Shift = ResponseOf<'listShifts'>['items'][number];

function ShiftRow({ shift }: { shift: Shift }) {
  const nonCash = shift.nonCash ? nonCashLabel(shift.nonCash) : '';
  return (
    <li className="rounded-2xl border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-bold">{shift.cashierName}</p>
        <p className="text-sm text-muted-foreground">
          {shiftTime(shift.openedAt)}{shift.closedAt ? ` – ${shiftTime(shift.closedAt)}` : ''}
        </p>
      </div>
      {shift.status === 'buka' ? (
        <p className="mt-1 text-sm text-muted-foreground">Masih terbuka · modal {formatRupiah(shift.openingFloat)}</p>
      ) : (
        <>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Modal awal</dt><dd className="text-right tabular-nums">{formatRupiah(shift.openingFloat)}</dd>
            <dt className="text-muted-foreground">Seharusnya di laci</dt><dd className="text-right tabular-nums">{formatRupiah(shift.expectedCash ?? 0)}</dd>
            <dt className="text-muted-foreground">Dihitung kasir</dt><dd className="text-right tabular-nums">{formatRupiah(shift.countedCash ?? 0)}</dd>
            <dt className="text-muted-foreground">Selisih</dt>
            <dd className={cn('text-right font-extrabold', shift.difference === 0 ? 'text-success-strong' : 'text-destructive')}>{differenceLabel(shift.difference ?? 0)}</dd>
          </dl>
          {nonCash && <p className="mt-2 text-sm text-muted-foreground">Masuk tanpa lewat laci: {nonCash}.</p>}
          {shift.note && <p className="mt-2 text-sm">Catatan: {shift.note}</p>}
          {shift.closedByName && shift.closedByName !== shift.cashierName && <p className="mt-1 text-xs text-muted-foreground">Ditutup oleh {shift.closedByName}</p>}
        </>
      )}
    </li>
  );
}

/** Every shift of the stall, newest first: the owner's view of who counted what and by how much it differed. */
export function ShiftHistoryScreen() {
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('kas.lihat_laporan');
  const first = useLoad(
    (signal) => (allowed ? api.request('listShifts', { params: { storeId: store.storeId }, query: { limit: 30 }, signal }) : Promise.resolve(null)),
    `${store.storeId}:${allowed}`,
  );
  const [more, setMore] = useState<Shift[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  const next = cursor === undefined ? first.data?.nextCursor ?? null : cursor;

  async function loadMore() {
    if (!next) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await api.request('listShifts', { params: { storeId: store.storeId }, query: { limit: 30, cursor: next } });
      setMore((previous) => [...previous, ...page.items]);
      setCursor(page.nextCursor);
    } catch (failure) {
      setMoreError(failure);
    } finally {
      setLoadingMore(false);
    }
  }

  const items = [...(first.data?.items ?? []), ...more];
  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-4">
      <PageHeader title="Shift kasir" subtitle={`Uang di laci setiap pergantian jaga di ${store.name}.`} />
      {!allowed ? (
        <StatusBlock kind="empty" title="Akses laporan dibatasi" description="Riwayat shift hanya bisa dilihat pemilik lapak." />
      ) : (
        <>
          <CashSubnav current="shift" />
          {first.error ? (
            <ErrorBlock error={first.error} onRetry={first.reload} retrying={first.loading} />
          ) : !first.data ? (
            <StatusBlock kind="loading" title="Memuat shift…" />
          ) : items.length === 0 ? (
            <StatusBlock kind="empty" title="Belum ada shift" description="Shift muncul di sini setelah kasir membukanya dari halaman Kasir." />
          ) : (
            <>
              <ul className="flex flex-col gap-3">{items.map((shift) => <ShiftRow key={shift.id} shift={shift} />)}</ul>
              {moreError ? <p role="alert" className="font-semibold text-destructive">{errorMessage(moreError)}</p> : null}
              {next && <Button type="button" variant="ghost" loading={loadingMore} onClick={loadMore} className="border border-border bg-card text-foreground hover:bg-surface">Tampilkan lebih banyak</Button>}
            </>
          )}
        </>
      )}
    </main>
  );
}

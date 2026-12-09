'use client';

import { formatRupiah } from '@bakulanku/shared';
import { ChevronRight, Hash } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, ApiError, errorMessage } from '@/lib/api';
import { isStep, runAction } from '@/lib/orders/actions';
import {
  BOARD_TABS, itemsSummary, nextAction, orderChip, sortForTab, sourceLabel, uniqueOrders, type Order, type TabId,
} from '@/lib/orders/board';
import { canHandOver, pickupHref } from '@/lib/orders/pickup';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { FirstStepsBanner } from '../settings/first-steps';

/** New orders appear without the merchant touching the phone. */
const REFRESH_MS = 30_000;
const ACTIVE = BOARD_TABS.filter((tab) => tab.id !== 'selesai').flatMap((tab) => tab.statuses);
const FINISHED = BOARD_TABS.find((tab) => tab.id === 'selesai')!.statuses;

async function fetchOrders(storeId: string, statuses: readonly Order['status'][], signal: AbortSignal) {
  const pages = await Promise.all(statuses.map((status) =>
    api.request('listMerchantOrders', { params: { storeId }, query: { status, limit: 100 }, signal })));
  return uniqueOrders(pages.flatMap((page) => page.items));
}

function useRefresh(reload: () => void) {
  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && reload();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload]);
}

function OrderCard({ order, onChanged }: {
  order: Order;
  /** `result` is the order as the server now has it, when the action went through. */
  onChanged: (result?: Order) => void;
}) {
  const { store } = useMerchantStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chip = orderChip(order);
  const action = nextAction(order, store.permissions);
  const href = `/pedagang/pesanan/${order.id}`;
  const time = new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  async function act() {
    if (!action || !isStep(action.kind)) return;
    setBusy(true);
    setError('');
    try {
      onChanged(await runAction(store.storeId, order, action.kind));
    } catch (failure) {
      setError(errorMessage(failure));
      // Reload only when the order changed under us, not when the signal dropped.
      if (failure instanceof ApiError && failure.status === 409) onChanged();
    }
    setBusy(false);
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-3.5 shadow-xs">
      <Link href={href} className="flex min-h-12 flex-col gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-ring">
        <span className="flex items-baseline justify-between gap-2">
          <strong className="min-w-0 text-base break-words">{order.buyerName}</strong>
          <span className="shrink-0 text-xs text-muted-foreground">{sourceLabel(order.source)} · {time}</span>
        </span>
        <span className="text-sm text-muted-foreground">{itemsSummary(order.items)}</span>
        <span className="flex items-center justify-between gap-2">
          <Badge tone={chip.tone}>{chip.label}</Badge>
          <span className="flex items-center gap-1 font-extrabold">
            {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
            <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
          </span>
        </span>
      </Link>
      {action && (isStep(action.kind)
        ? <Button onClick={act} loading={busy}>{action.label}</Button>
        : <Button asChild><Link href={action.kind === 'serahkan' ? pickupHref(order.id) : href}>{action.label}</Link></Button>)}
      <FormError message={error} />
    </li>
  );
}

export function OrderBoard() {
  const { store } = useMerchantStore();
  const [tab, setTab] = useState<TabId>('baru');
  const active = useLoad((signal) => fetchOrders(store.storeId, ACTIVE, signal), store.storeId);
  const finished = useLoad((signal) => fetchOrders(store.storeId, FINISHED, signal),
    tab === 'selesai' ? store.storeId : null);
  useRefresh(active.reload);

  /** Shows the new state at once, so a slow reload never leaves the old button to be tapped again. */
  function changed(result?: Order) {
    if (result && active.data) active.setData(active.data.map((o) => (o.id === result.id ? result : o)));
    active.reload();
  }

  const source = tab === 'selesai' ? finished : active;
  const current = BOARD_TABS.find((t) => t.id === tab)!;
  const inTab = (orders: Order[], statuses: readonly Order['status'][]) => orders.filter((o) => statuses.includes(o.status));
  const shown = source.data ? sortForTab(tab, inTab(source.data, current.statuses)) : null;
  const today = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });

  let body;
  if (!shown) {
    body = source.error
      ? <ErrorBlock error={source.error} onRetry={source.reload} retrying={source.loading} />
      : <StatusBlock kind="loading" title="Memuat pesanan…" />;
  } else if (shown.length === 0) {
    body = <StatusBlock kind="empty" title={current.empty} />;
  } else {
    body = (
      <ul className="flex flex-col gap-3">
        {shown.map((order) => <OrderCard key={order.id} order={order} onChanged={changed} />)}
      </ul>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 pb-24">
      <PageHeader title="Pesanan" subtitle={`${today} · ${store.name}`}
        action={canHandOver(store) && (
          <Button asChild variant="outline" className="shrink-0 whitespace-nowrap">
            <Link href={pickupHref()}><Hash aria-hidden />Kode ambil</Link>
          </Button>
        )} />
      <FirstStepsBanner />
      <div role="group" aria-label="Status pesanan" className="mb-3 grid grid-cols-4 gap-1.5">
        {BOARD_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center rounded-xl text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              tab === t.id ? 'bg-foreground text-background shadow-xs' : 'bg-chip text-foreground hover:bg-accent',
            )}
          >
            {t.label}{' '}
            {t.id !== 'selesai' && <span className="text-base tabular-nums">{active.data ? inTab(active.data, t.statuses).length : '–'}</span>}
          </button>
        ))}
      </div>
      {shown && !!source.error && (
        <div className="mb-3"><FormError message={`Daftar belum diperbarui. ${errorMessage(source.error)}`} /></div>
      )}
      {body}
    </main>
  );
}

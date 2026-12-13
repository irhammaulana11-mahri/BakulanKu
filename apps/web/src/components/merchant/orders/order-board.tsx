'use client';

import { formatQuantity, formatRupiah, ORDER_STATUS_LABELS } from '@bakulanku/shared';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  ExternalLink,
  Eye,
  Hash,
  PackageCheck,
  Phone,
  RefreshCw,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, ApiError, errorMessage } from '@/lib/api';
import { isStep, runAction } from '@/lib/orders/actions';
import {
  BOARD_TABS, itemsSummary, nextAction, orderChip, sortForTab, sourceLabel, uniqueOrders, type Order, type TabId,
} from '@/lib/orders/board';
import { canHandOver, pickupHref } from '@/lib/orders/pickup';
import { useLoad } from '@/lib/use-load';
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

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'PB';
}

function OrderActionButton({
  order,
  onChanged,
  onError,
  compact = false,
}: {
  order: Order;
  onChanged: (result?: Order, message?: string) => void;
  onError: (message: string) => void;
  compact?: boolean;
}) {
  const { store } = useMerchantStore();
  const [busy, setBusy] = useState(false);
  const action = nextAction(order, store.permissions);
  const href = `/pedagang/pesanan/${order.id}`;

  if (!action) return null;

  async function act() {
    if (!action || !isStep(action.kind)) return;
    setBusy(true);
    onError('');
    try {
      const result = await runAction(store.storeId, order, action.kind);
      onChanged(result, `Pesanan ${order.buyerName} diperbarui.`);
    } catch (failure) {
      onError(errorMessage(failure));
      if (failure instanceof ApiError && failure.status === 409) onChanged();
    }
    setBusy(false);
  }

  const sizeClass = compact ? 'min-h-10 px-3 text-xs' : '';
  if (isStep(action.kind)) {
    if (compact && action.kind === 'terima') {
      return (
        <Button
          type="button"
          size="icon"
          aria-label={action.label}
          title={action.label}
          onClick={act}
          loading={busy}
          className="size-10"
        >
          {!busy && <Check aria-hidden className="size-4" />}
        </Button>
      );
    }
    return (
      <Button type="button" onClick={act} loading={busy} className={sizeClass}>
        {action.label}
      </Button>
    );
  }
  return (
    <Button asChild className={sizeClass}>
      <Link href={action.kind === 'serahkan' ? pickupHref(order.id) : href}>{action.label}</Link>
    </Button>
  );
}

function OrderCard({ order, onChanged, onPreview }: {
  order: Order;
  onChanged: (result?: Order, message?: string) => void;
  onPreview: (order: Order) => void;
}) {
  const [error, setError] = useState('');
  const chip = orderChip(order);
  const time = new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  return (
    <li className="flex flex-col gap-3 p-4">
      <button
        type="button"
        onClick={() => onPreview(order)}
        className="flex min-h-12 w-full cursor-pointer flex-col gap-1.5 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="flex w-full items-baseline justify-between gap-2">
          <strong className="min-w-0 text-base break-words">{order.buyerName}</strong>
          <span className="shrink-0 text-xs text-muted-foreground">{sourceLabel(order.source)} · {time}</span>
        </span>
        {order.buyerPhone && order.buyerPhone !== '-' && (
          <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
            <Phone aria-hidden className="size-3" />
            {order.buyerPhone}
          </span>
        )}
        {(order.parent || order.addOns.length > 0) && (
          <span className="flex flex-wrap items-center gap-1.5">
            {order.parent && <Badge tone="neutral">Tambahan untuk {order.parent.code}</Badge>}
            {order.addOns.length > 0 && <Badge tone="neutral">{order.addOns.length} tambahan</Badge>}
          </span>
        )}
        <span className="text-sm text-muted-foreground">{itemsSummary(order.items)}</span>
        <span className="flex w-full items-center justify-between gap-2">
          <Badge tone={chip.tone}>{chip.label}</Badge>
          <span className="flex items-center gap-1 font-extrabold tabular-nums">
            {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
            <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
          </span>
        </span>
      </button>
      <OrderActionButton order={order} onChanged={onChanged} onError={setError} />
      <FormError message={error} />
    </li>
  );
}

function OrderRow({ order, onChanged, onPreview }: {
  order: Order;
  onChanged: (result?: Order, message?: string) => void;
  onPreview: (order: Order) => void;
}) {
  const [error, setError] = useState('');
  const chip = orderChip(order);
  const time = new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <tr className="transition-colors hover:bg-surface/80">
        <td className="px-4 py-3">
          <button
            type="button"
            onClick={() => onPreview(order)}
            className="flex cursor-pointer items-center gap-3 rounded-lg text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong">
              {initials(order.buyerName)}
            </span>
            <span className="min-w-0">
              <span className="block">{order.buyerName}</span>
              {order.buyerPhone && order.buyerPhone !== '-' && (
                <span className="block text-xs font-normal tabular-nums text-muted-foreground">{order.buyerPhone}</span>
              )}
              {order.parent && (
                <span className="block text-xs font-semibold text-primary-strong">Tambahan untuk {order.parent.code}</span>
              )}
              {order.addOns.length > 0 && (
                <span className="block text-xs font-semibold text-muted-foreground">{order.addOns.length} pesanan tambahan</span>
              )}
            </span>
          </button>
        </td>
        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">
          {sourceLabel(order.source)} · <span className="tabular-nums">{time}</span>
        </td>
        <td className="max-w-xs px-4 py-3 text-sm text-muted-foreground">
          <span className="line-clamp-2">{itemsSummary(order.items)}</span>
        </td>
        <td className="px-4 py-3 whitespace-nowrap">
          <Badge tone={chip.tone}>{chip.label}</Badge>
        </td>
        <td className="px-4 py-3 text-sm font-extrabold tabular-nums whitespace-nowrap">
          {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
        </td>
        <td className="px-4 py-3 text-right">
          <div className="inline-flex items-center justify-end gap-2">
            <OrderActionButton compact order={order} onChanged={onChanged} onError={setError} />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Pratinjau pesanan ${order.buyerName}`}
              title="Pratinjau detail"
              onClick={() => onPreview(order)}
              className="size-10 text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
            >
              <Eye aria-hidden className="size-4" />
            </Button>
          </div>
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={6} className="px-4 pb-3">
            <FormError message={error} />
          </td>
        </tr>
      )}
    </>
  );
}

const MONTH_KEY_FORMAT = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Jakarta' });

function monthKeyOf(iso: string): string {
  return MONTH_KEY_FORMAT.format(new Date(iso)).slice(0, 7);
}

export function OrderBoard() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const [tab, setTab] = useState<TabId>('baru');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('');
  const [notice, setNotice] = useState('');
  const [previewOrderId, setPreviewOrderId] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState('');
  const active = useLoad((signal) => fetchOrders(store.storeId, ACTIVE, signal), store.storeId);
  const finished = useLoad((signal) => fetchOrders(store.storeId, FINISHED, signal), store.storeId);
  useRefresh(active.reload);

  /** Shows the new state at once, so a slow reload never leaves the old button to be tapped again. */
  function changed(result?: Order, message?: string) {
    if (message) setNotice(message);
    if (result && active.data) active.setData(active.data.map((o) => (o.id === result.id ? result : o)));
    active.reload();
    finished.reload();
  }

  const source = tab === 'selesai' ? finished : active;
  const current = BOARD_TABS.find((t) => t.id === tab)!;
  const inTab = (orders: Order[], statuses: readonly Order['status'][]) => orders.filter((o) => statuses.includes(o.status));

  const filtered = useMemo(() => {
    if (!source.data) return null;
    let base = sortForTab(tab, inTab(source.data, current.statuses));
    if (tab === 'selesai' && monthFilter) {
      base = base.filter((o) => monthKeyOf(o.createdAt) === monthFilter);
    }
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((o) =>
      o.buyerName.toLowerCase().includes(q)
      || o.buyerPhone.toLowerCase().includes(q)
      || o.code.toLowerCase().includes(q)
      || itemsSummary(o.items).toLowerCase().includes(q),
    );
  }, [source.data, tab, current.statuses, monthFilter, search]);

  const paged = useClientPagination(filtered ?? [], 10);
  const previewOrder = useMemo(
    () => (source.data ?? []).find((o) => o.id === previewOrderId) ?? null,
    [source.data, previewOrderId],
  );
  const today = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });
  const currentMonthKey = monthKeyOf(new Date().toISOString());
  const finishedThisMonthCount = useMemo(() => {
    if (!finished.data) return undefined;
    return finished.data.filter((o) => o.status === 'selesai' && monthKeyOf(o.createdAt) === currentMonthKey).length;
  }, [finished.data, currentMonthKey]);

  const countFor = (id: TabId) => {
    if (id === 'selesai') return finishedThisMonthCount;
    if (!active.data) return undefined;
    const target = BOARD_TABS.find((t) => t.id === id);
    return target ? inTab(active.data, target.statuses).length : undefined;
  };

  function selectTab(next: TabId) {
    setTab(next);
    paged.setPage(1);
  }

  return (
    <main className="w-full space-y-6 pb-24 lg:pb-4">
      <PageHeader
        title="Pesanan"
        subtitle={`Pantau pesanan masuk, konfirmasi harga, dan proses pengambilan di ${store.name} · ${today}.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {canHandOver(store) && (
              <Button asChild variant="ghost" className="shrink-0 gap-2 border border-border bg-card text-sm text-foreground hover:bg-surface">
                <Link href={pickupHref()}>
                  <Hash aria-hidden className="size-4 text-primary-strong" />
                  Kode ambil
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="default"
              loading={active.loading || finished.loading}
              onClick={() => {
                active.reload();
                finished.reload();
              }}
              className="gap-2 text-sm"
            >
              <RefreshCw aria-hidden className="size-4" />
              Segarkan
            </Button>
          </div>
        }
      />

      <FirstStepsBanner />

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <AdminStatCard
          icon={ClipboardList}
          label="Pesanan baru"
          value={countFor('baru') ?? 0}
          hint="Perlu konfirmasi"
          tone={(countFor('baru') ?? 0) > 0 ? 'warning' : 'neutral'}
          active={tab === 'baru'}
          onClick={() => selectTab('baru')}
        />
        <AdminStatCard
          icon={Clock}
          label="Disiapkan"
          value={countFor('siapkan') ?? 0}
          hint="Sedang dikemas"
          tone="primary"
          active={tab === 'siapkan'}
          onClick={() => selectTab('siapkan')}
        />
        <AdminStatCard
          icon={PackageCheck}
          label="Siap diambil"
          value={countFor('siap') ?? 0}
          hint="Menunggu pembeli"
          tone={(countFor('siap') ?? 0) > 0 ? 'success' : 'neutral'}
          href={canHandOver(store) ? pickupHref() : undefined}
          actionLabel={canHandOver(store) ? 'Serahkan' : undefined}
          active={tab === 'siap'}
          onClick={() => selectTab('siap')}
        />
        <AdminStatCard
          icon={CheckCircle2}
          label="Selesai bulan ini"
          value={finishedThisMonthCount ?? 0}
          hint="Transaksi bulan berjalan"
          tone="success"
          active={tab === 'selesai'}
          onClick={() => selectTab('selesai')}
        />
      </div>

      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
      {filtered && !!source.error && (
        <FormError message={`Daftar belum diperbarui. ${errorMessage(source.error)}`} />
      )}

      {/* Unified E-Commerce Orders Card */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="space-y-4 border-b bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Daftar Pesanan Lapak</h2>
              <p className="text-xs text-muted-foreground">Kelola pesanan dari link toko maupun kasir dalam satu tempat</p>
            </div>
            <div className="overflow-x-auto pb-1">
              <AdminTabs
                ariaLabel="Status pesanan"
                value={tab}
                onChange={selectTab}
                items={BOARD_TABS.map((t) => ({
                  id: t.id,
                  label: t.label,
                  badge: countFor(t.id),
                }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="lg:max-w-md">
              <TextField
                subtle
                label="Cari pesanan"
                placeholder="Nama pembeli atau nama barang..."
                type="search"
                autoComplete="off"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  paged.setPage(1);
                }}
              />
            </div>

            {tab === 'selesai' && (
              <div className="flex items-end gap-2 sm:w-auto">
                <TextField
                  subtle
                  label="Bulan & tahun"
                  type="month"
                  value={monthFilter}
                  onChange={(e) => {
                    setMonthFilter(e.target.value);
                    paged.setPage(1);
                  }}
                />
                {monthFilter && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setMonthFilter('');
                      paged.setPage(1);
                    }}
                    className="border border-border bg-card text-xs text-foreground hover:bg-surface sm:text-sm"
                  >
                    Semua
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {!filtered ? (
          <div className="p-4">
            {source.error ? (
              <ErrorBlock error={source.error} onRetry={source.reload} retrying={source.loading} />
            ) : (
              <StatusBlock kind="loading" title="Memuat pesanan…" />
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-4">
            <StatusBlock
              kind="empty"
              title={search.trim() ? 'Tidak ada pesanan yang cocok dengan pencarian.' : current.empty}
            />
          </div>
        ) : wide ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar pesanan lapak</caption>
              <thead className="border-b bg-surface">
                <tr>
                  <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Pembeli</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Sumber &amp; Waktu</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Barang</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Status</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Total</th>
                  <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {paged.pageItems.map((order) => (
                  <OrderRow
                    key={order.id}
                    order={order}
                    onChanged={changed}
                    onPreview={(item) => {
                      setDrawerError('');
                      setPreviewOrderId(item.id);
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {paged.pageItems.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                onChanged={changed}
                onPreview={(item) => {
                  setDrawerError('');
                  setPreviewOrderId(item.id);
                }}
              />
            ))}
          </ul>
        )}

        <TablePagination
          embedded
          page={paged.page}
          pageSize={paged.pageSize}
          totalPages={paged.totalPages}
          totalItems={paged.totalItems}
          startIndex={paged.startIndex}
          endIndex={paged.endIndex}
          onPageChange={paged.setPage}
          onPageSizeChange={paged.setPageSize}
        />
      </div>

      {/* Order Preview Drawer */}
      <PreviewDrawer
        open={previewOrder !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewOrderId(null);
        }}
        title={previewOrder?.buyerName ?? ''}
        subtitle={previewOrder ? `${sourceLabel(previewOrder.source)} · ${new Date(previewOrder.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}` : undefined}
        footer={
          previewOrder ? (
            <>
              <Button asChild variant="ghost" className="gap-2 border border-border bg-card text-foreground hover:bg-surface">
                <Link href={`/pedagang/pesanan/${previewOrder.id}`}>
                  <ExternalLink aria-hidden className="size-4" />
                  Lihat detail pesanan
                </Link>
              </Button>
              <OrderActionButton
                order={previewOrder}
                onChanged={(res, msg) => {
                  setPreviewOrderId(null);
                  changed(res, msg);
                }}
                onError={setDrawerError}
              />
            </>
          ) : undefined
        }
      >
        {previewOrder && (
          <div className="space-y-4">
            <FormError message={drawerError} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone={orderChip(previewOrder).tone}>{orderChip(previewOrder).label}</Badge>
              <span className="text-lg font-extrabold tabular-nums text-primary-strong">
                {formatRupiah(previewOrder.finalTotal ?? previewOrder.estimatedTotal)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-surface/60 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-muted-foreground">
                Kode: <strong className="text-foreground">{previewOrder.code}</strong>
              </span>
              {previewOrder.buyerPhone && previewOrder.buyerPhone !== '-' && (
                <span className="inline-flex items-center gap-1 font-bold tabular-nums text-foreground">
                  <Phone aria-hidden className="size-3.5 text-primary-strong" />
                  {previewOrder.buyerPhone}
                </span>
              )}
            </div>

            {(previewOrder.parent || previewOrder.addOns.length > 0) && (
              <section className="space-y-2 rounded-2xl border bg-surface p-4 text-sm">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Tambahan pesanan
                </h3>
                {previewOrder.parent && (
                  <p className="text-foreground">
                    Tambahan untuk{' '}
                    <Link
                      href={`/pedagang/pesanan/${previewOrder.parent.id}`}
                      className="font-bold text-primary-strong underline-offset-4 hover:underline"
                    >
                      {previewOrder.parent.code}
                    </Link>
                  </p>
                )}
                {previewOrder.addOns.length > 0 && (
                  <ul className="divide-y">
                    {previewOrder.addOns.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                        <Link
                          href={`/pedagang/pesanan/${a.id}`}
                          className="font-bold text-primary-strong underline-offset-4 hover:underline"
                        >
                          Tambahan {a.code} ({ORDER_STATUS_LABELS[a.status]})
                        </Link>
                        <span className="font-extrabold tabular-nums">{formatRupiah(a.total)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            <section className="rounded-2xl border bg-surface p-4">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Daftar Barang ({previewOrder.items.length})
              </h3>
              <ul className="divide-y">
                {previewOrder.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-bold">{item.productName}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)}
                      </p>
                    </div>
                    <span className="text-sm font-extrabold tabular-nums">
                      {formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </PreviewDrawer>
    </main>
  );
}

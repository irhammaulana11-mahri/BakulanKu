'use client';

import { formatQuantity, formatRupiah, ORDER_STATUS_LABELS } from '@bakulanku/shared';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Hash,
  MessageCircle,
  PackageCheck,
  Phone,
  Play,
  RefreshCw,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
type ViewId = TabId | 'aktif';
const ALL_ACTIVE_VIEW = { id: 'aktif', label: 'Semua aktif', statuses: ACTIVE, empty: 'Belum ada pesanan aktif' } as const;
const STATUS_CHIPS = [ALL_ACTIVE_VIEW, ...BOARD_TABS];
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

function pickupLabel(order: Order): string {
  const verb = order.delivery.method === 'kirim' ? 'Kirim' : 'Ambil';
  if (!order.pickupAt) return `${verb} secepatnya`;
  return `${verb} ${new Date(order.pickupAt).toLocaleString('id-ID', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'PB';
}

const STEP_ICONS: Partial<Record<string, LucideIcon>> = { terima: Check, siapkan: Play, siap: PackageCheck };

/** Hover/focus tooltip rendered with fixed positioning so table overflow never clips it. */
function IconTip({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  function show() {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.top - 6, right: Math.max(8, window.innerWidth - rect.right) });
  }

  return (
    <span
      ref={ref}
      onMouseEnter={show}
      onMouseLeave={() => setPos(null)}
      onFocus={show}
      onBlur={() => setPos(null)}
      className="inline-flex"
    >
      {children}
      {pos && (
        <span
          aria-hidden
          style={{ top: pos.top, right: pos.right }}
          className="pointer-events-none fixed z-50 -translate-y-full rounded-md bg-foreground px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-background shadow-md"
        >
          {label}
        </span>
      )}
    </span>
  );
}

/** Direct icon shortcuts for order detail and WhatsApp chat. */
function RowQuickActions({ order }: { order: Order }) {
  const hasPhone = order.source !== 'kasir' && order.buyerPhone && order.buyerPhone !== '-';
  return (
    <>
      {hasPhone && (
        <IconTip label="Chat WhatsApp">
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="size-12 border border-border bg-card text-success-strong hover:bg-surface"
          >
            <a
              href={`https://wa.me/${order.buyerPhone.replace(/\D/g, '')}`}
              target="_blank"
              rel="noreferrer"
              aria-label={`Chat WhatsApp ${order.buyerName}`}
              title="Chat WhatsApp"
            >
              <MessageCircle aria-hidden className="size-4" />
            </a>
          </Button>
        </IconTip>
      )}
      <IconTip label="Lihat detail">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-12 border border-border bg-card text-foreground hover:bg-surface"
        >
          <Link
            href={`/pedagang/pesanan/${order.id}`}
            aria-label={`Lihat detail pesanan ${order.buyerName}`}
            title="Lihat detail"
          >
            <ExternalLink aria-hidden className="size-4 text-primary-strong" />
          </Link>
        </Button>
      </IconTip>
    </>
  );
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

  const sizeClass = compact ? 'min-h-12 px-3.5 text-sm' : '';
  if (isStep(action.kind)) {
    const StepIcon = STEP_ICONS[action.kind];
    if (compact && StepIcon) {
      return (
        <IconTip label={action.label}>
          <Button
            type="button"
            size="icon"
            aria-label={action.label}
            title={action.label}
            onClick={act}
            loading={busy}
            className="size-12"
          >
            {!busy && <StepIcon aria-hidden className="size-4" />}
          </Button>
        </IconTip>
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
  const total = order.finalTotal ?? order.estimatedTotal;

  return (
    <li className="flex flex-col gap-3.5 rounded-2xl border bg-card p-4 shadow-card">
      <button
        type="button"
        onClick={() => onPreview(order)}
        className="flex min-h-12 w-full cursor-pointer flex-col gap-3 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="inline-flex shrink-0 items-center rounded-md bg-primary-soft px-2 py-0.5 text-xs font-extrabold tracking-wide whitespace-nowrap text-primary-strong tabular-nums">
            {order.code}
          </span>
          <Badge tone={chip.tone} className="shrink-0 whitespace-nowrap">{chip.label}</Badge>
        </span>

        <span className="flex w-full min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong"
          >
            {initials(order.buyerName)}
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block text-base font-extrabold text-foreground break-words">{order.buyerName}</strong>
            {order.buyerPhone && order.buyerPhone !== '-' && (
              <span className="mt-0.5 inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                <Phone aria-hidden className="size-3 shrink-0" />
                <span>{order.buyerPhone}</span>
              </span>
            )}
          </span>
        </span>

        {(order.parent || order.addOns.length > 0) && (
          <span className="flex flex-wrap items-center gap-1.5">
            {order.parent && <Badge tone="neutral">Tambahan untuk {order.parent.code}</Badge>}
            {order.addOns.length > 0 && <Badge tone="neutral">{order.addOns.length} tambahan</Badge>}
          </span>
        )}

        <span className="rounded-xl bg-surface/80 px-3 py-2.5 text-sm leading-relaxed text-foreground">
          {itemsSummary(order.items)}
        </span>

        <span className="flex w-full flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Clock aria-hidden className="size-3.5 text-primary-strong" />
              <span className="capitalize">{pickupLabel(order)}</span>
            </span>
            <span className="tabular-nums">{sourceLabel(order.source)} · {time}</span>
          </span>
          <span className="text-right">
            <span className="block text-[11px] font-semibold text-muted-foreground">
              {order.finalTotal === null ? 'Perkiraan' : 'Total'}
            </span>
            <span className="text-xl font-extrabold tabular-nums text-foreground">
              {formatRupiah(total)}
            </span>
          </span>
        </span>
      </button>
      <div className="flex flex-col gap-2 border-t pt-3">
        <div className="w-full empty:hidden [&>*]:w-full">
          <OrderActionButton order={order} onChanged={onChanged} onError={setError} />
        </div>
        <div className="flex items-center justify-end gap-2">
          <RowQuickActions order={order} />
        </div>
      </div>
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
      <tr onClick={() => onPreview(order)} className="cursor-pointer transition-colors hover:bg-surface/80">
        <td className="px-4 py-3">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onPreview(order);
            }}
            className="flex cursor-pointer items-center gap-3 rounded-lg text-left font-bold focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong">
              {initials(order.buyerName)}
            </span>
            <span className="min-w-0">
              <span className="block">{order.buyerName}</span>
              <span className="block text-xs font-normal tabular-nums text-muted-foreground">
                <span className="font-bold text-primary-strong">{order.code}</span>
                {order.buyerPhone && order.buyerPhone !== '-' && <> · {order.buyerPhone}</>}
              </span>
              {order.parent && (
                <span className="block text-xs font-semibold text-primary-strong">Tambahan untuk {order.parent.code}</span>
              )}
              {order.addOns.length > 0 && (
                <span className="block text-xs font-semibold text-muted-foreground">{order.addOns.length} pesanan tambahan</span>
              )}
            </span>
          </button>
        </td>
        <td className="px-4 py-3 text-sm whitespace-nowrap">
          <span className="block font-semibold text-foreground">{sourceLabel(order.source)} · {time}</span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground capitalize">
            <Clock aria-hidden className="size-3 text-primary-strong" />
            {pickupLabel(order)}
          </span>
        </td>
        <td className="max-w-xs px-4 py-3 text-sm text-muted-foreground">
          <span className="line-clamp-2">{itemsSummary(order.items)}</span>
        </td>
        <td className="px-4 py-3 whitespace-nowrap">
          <Badge tone={chip.tone}>{chip.label}</Badge>
        </td>
        <td className="px-4 py-3 text-base font-extrabold tabular-nums whitespace-nowrap text-foreground">
          {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
        </td>
        <td className="px-4 py-3 text-right" onClick={(event) => event.stopPropagation()}>
          <div className="inline-flex items-center justify-end gap-2">
            <OrderActionButton compact order={order} onChanged={onChanged} onError={setError} />
            <RowQuickActions order={order} />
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
  const [tab, setTab] = useState<ViewId>('baru');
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
  const current = tab === 'aktif' ? ALL_ACTIVE_VIEW : BOARD_TABS.find((t) => t.id === tab)!;
  const inTab = (orders: Order[], statuses: readonly Order['status'][]) => orders.filter((o) => statuses.includes(o.status));

  const filtered = useMemo(() => {
    if (!source.data) return null;
    let base = sortForTab(tab === 'aktif' ? 'baru' : tab, inTab(source.data, current.statuses));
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

  const countFor = (id: ViewId) => {
    if (id === 'selesai') return finishedThisMonthCount;
    if (!active.data) return undefined;
    if (id === 'aktif') return active.data.length;
    const target = BOARD_TABS.find((t) => t.id === id);
    return target ? inTab(active.data, target.statuses).length : undefined;
  };

  // An unknown count (still loading, or the load failed) is never shown as zero.
  const newCount = countFor('baru');
  const newOrdersNote =
    newCount === undefined
      ? active.error ? 'Daftar pesanan belum termuat' : 'Memuat pesanan…'
      : newCount > 0 ? `${newCount} perlu konfirmasi` : 'Tidak ada pesanan baru';
  const known = (n: number | undefined) => n ?? '–';

  function selectTab(next: ViewId) {
    setTab(next);
    paged.setPage(1);
  }

  return (
    <main className="w-full space-y-6 pb-24 lg:pb-4">
      <PageHeader
        title="Pesanan"
        subtitle={`${today} · ${newOrdersNote}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {canHandOver(store) && (
              <Button asChild variant={(countFor('siap') ?? 0) > 0 ? 'default' : 'ghost'} className={cn('shrink-0 gap-2 text-sm', (countFor('siap') ?? 0) === 0 && 'border border-border bg-card text-foreground hover:bg-surface')}>
                <Link href={pickupHref()}>
                  <Hash aria-hidden className="size-4" />
                  Kode ambil
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              loading={active.loading || finished.loading}
              aria-label="Segarkan daftar pesanan"
              title="Segarkan"
              onClick={() => {
                active.reload();
                finished.reload();
              }}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              {!(active.loading || finished.loading) && <RefreshCw aria-hidden className="size-4" />}
            </Button>
          </div>
        }
      />

      <FirstStepsBanner />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <AdminStatCard
          icon={ClipboardList}
          label="Pesanan baru"
          value={known(countFor('baru'))}
          hint="Perlu konfirmasi"
          tone={(countFor('baru') ?? 0) > 0 ? 'warning' : 'neutral'}
          active={tab === 'baru'}
          onClick={() => selectTab('baru')}
        />
        <AdminStatCard
          icon={Clock}
          label="Disiapkan"
          value={known(countFor('siapkan'))}
          hint="Sedang dikemas"
          tone="primary"
          active={tab === 'siapkan'}
          onClick={() => selectTab('siapkan')}
        />
        <AdminStatCard
          icon={PackageCheck}
          label="Siap diambil"
          value={known(countFor('siap'))}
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
          value={known(finishedThisMonthCount)}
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

      {/* Orders card */}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:min-w-0 lg:flex-1">
            <div className="relative w-full sm:max-w-sm">
              <label htmlFor="order-search" className="sr-only">Cari pesanan</label>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="order-search"
                type="search"
                autoComplete="off"
                placeholder="Cari nama, HP, kode"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  paged.setPage(1);
                }}
                className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => { setSearch(''); paged.setPage(1); }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                >
                  <X aria-hidden className="size-4" />
                </button>
              )}
            </div>

            {tab === 'selesai' && (
              <div className="flex items-center gap-2 sm:w-auto">
                <label htmlFor="order-month" className="sr-only">Bulan dan tahun</label>
                <input
                  id="order-month"
                  type="month"
                  value={monthFilter}
                  onChange={(e) => {
                    setMonthFilter(e.target.value);
                    paged.setPage(1);
                  }}
                  className="h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none sm:w-auto"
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

          <div className="max-w-full overflow-x-auto pb-1 lg:shrink-0 lg:pb-0">
            <AdminTabs
              ariaLabel="Status pesanan"
              value={tab}
              onChange={selectTab}
              items={STATUS_CHIPS.map((t) => ({
                id: t.id,
                label: t.label,
                badge: countFor(t.id),
              }))}
            />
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
              description={search.trim() ? 'Coba kata kunci lain atau hapus pencarian.' : tab === 'baru' ? 'Bagikan link toko Anda agar pembeli bisa memesan.' : undefined}
            />
          </div>
        ) : wide ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar pesanan lapak</caption>
              <thead className="border-b bg-surface">
                <tr>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Pembeli</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Sumber & waktu</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Status</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Total</th>
                  <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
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
          <ul className="space-y-3 bg-surface/40 p-3 sm:p-4">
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
              <Button asChild variant="ghost" size="icon" className="border border-border bg-card text-foreground hover:bg-surface">
                <Link href={`/pedagang/pesanan/${previewOrder.id}`} aria-label="Buka halaman detail pesanan" title="Buka halaman detail">
                  <ExternalLink aria-hidden className="size-4" />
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
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary-soft px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-primary-strong">Kode booking</p>
                <p className="text-xl font-extrabold tracking-wider tabular-nums text-primary-strong">{previewOrder.code}</p>
              </div>
              <Badge tone={orderChip(previewOrder).tone} className="shrink-0 bg-card">{orderChip(previewOrder).label}</Badge>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border bg-surface/60 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-foreground">{previewOrder.buyerName}</p>
                {previewOrder.buyerPhone && previewOrder.buyerPhone !== '-' && (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-muted-foreground">
                    <Phone aria-hidden className="size-3.5 text-primary-strong" />
                    {previewOrder.buyerPhone}
                  </p>
                )}
              </div>
              {previewOrder.source !== 'kasir' && previewOrder.buyerPhone && previewOrder.buyerPhone !== '-' && (
                <Button asChild variant="ghost" size="icon" className="shrink-0 border border-border bg-card text-success-strong hover:bg-surface">
                  <a
                    href={`https://wa.me/${previewOrder.buyerPhone.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Chat WhatsApp ${previewOrder.buyerName}`}
                    title="Chat WhatsApp"
                  >
                    <MessageCircle aria-hidden className="size-4" />
                  </a>
                </Button>
              )}
            </div>

            {(previewOrder.parent || previewOrder.addOns.length > 0) && (
              <section className="space-y-2 rounded-2xl border bg-surface p-4 text-sm">
                <h3 className="text-sm font-bold text-foreground">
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
              <h3 className="mb-3 text-sm font-bold text-foreground">
                Daftar barang ({previewOrder.items.length})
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
              <div className="mt-3 flex items-center justify-between border-t pt-3">
                <span className="text-sm font-semibold text-muted-foreground">Total</span>
                <span className="text-lg font-extrabold tabular-nums text-foreground">
                  {formatRupiah(previewOrder.finalTotal ?? previewOrder.estimatedTotal)}
                </span>
              </div>
            </section>
          </div>
        )}
      </PreviewDrawer>
    </main>
  );
}

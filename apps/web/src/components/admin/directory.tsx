'use client';

import { PLAN_LABELS, STORE_ROLES, STORE_STATUSES, type Plan } from '@bakulanku/shared';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Crown,
  ExternalLink,
  Eye,
  Lock,
  MessageCircle,
  Phone,
  Power,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Star,
  Store as StoreIcon,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { RatingBadge, StarRow } from '@/components/buyer/store-reviews';
import { useAdminRefresh } from './admin-shell';
import { AdminStatCard } from './stat-card';
import { SubscriptionPanel } from './subscription-panel';
import { SupportAccessPanel } from './support-access';
import { TablePagination, useClientPagination } from './table-pagination';
import { AdminTabs } from './tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { TextAreaField } from '@/components/ui/text-area-field';
import { TextField } from '@/components/ui/text-field';
import { api, type ResponseOf } from '@/lib/api';
import { errorMessage } from '@/lib/api/errors';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { planLine } from '@/lib/admin/subscription-form';
import { useLoad } from '@/lib/use-load';
import { useWide } from './use-wide';

type Store = ResponseOf<'listAdminStores'>['items'][number];
type User = ResponseOf<'listAdminUsers'>['items'][number];
interface Props { onAccessLost: (error: unknown) => void }

const STATUS_LABEL: Record<(typeof STORE_STATUSES)[number], string> = { aktif: 'Aktif', nonaktif: 'Nonaktif' };
const ROLE_LABEL: Record<(typeof STORE_ROLES)[number], string> = { pemilik: 'Pemilik', karyawan: 'Karyawan', pembeli: 'Pembeli' };
const PLAN_TONE = { pemula: 'neutral', pedagang: 'warning', juragan: 'success' } as const;

/** Search box; the value is applied after the typing pauses, and a one-letter search is not sent (the API wants 2). */
export function useSearch() {
  const [text, setText] = useState('');
  const [q, setQ] = useState<string>();
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim().length >= 2 ? text.trim() : undefined), 350);
    return () => clearTimeout(timer);
  }, [text]);
  return { text, setText, q };
}

/** A page-by-page list that restarts when the filters change. */
export function usePagedList<T extends { id: string | number }>(
  fetchPage: (cursor: string | undefined) => Promise<{ items: T[]; nextCursor: string | null }>,
  filterKey: string,
  onAccessLost: (error: unknown) => void,
) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();
  const latest = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const load = useCallback(async (after?: string) => {
    const ticket = ++latest.current;
    setLoading(true);
    setError(undefined);
    if (!after) { setItems([]); setCursor(null); }
    try {
      const page = await fetchRef.current(after);
      if (ticket !== latest.current) return;
      setItems((current) => (after ? [...current, ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (failure) {
      if (ticket !== latest.current) return;
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(failure);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [onAccessLost]);

  // `filterKey` stands for the filters: a change restarts the list.
  useEffect(() => void load(), [load, filterKey]);
  // A failed "Muat lagi" retries that page; a failed first load retries the first page.
  return { items, cursor, loading, error, more: () => load(cursor ?? undefined), retry: () => load(cursor ?? undefined), reload: () => load() };
}

export function ListFooter({ list, empty, noun }: { list: ReturnType<typeof usePagedList<{ id: string | number }>>; empty: string; noun: string }) {
  const { items, cursor, loading, error } = list;
  return (
    <>
      {loading && items.length === 0 && <StatusBlock kind="loading" title={`Memuat ${noun}…`} />}
      {!loading && error === undefined && items.length === 0 && <StatusBlock kind="empty" title={empty} />}
      {error !== undefined && <ErrorBlock error={error} onRetry={list.retry} retrying={loading} />}
      {cursor && error === undefined && items.length > 0 && (
        <Button variant="outline" className="mt-3 w-full lg:w-auto" loading={loading} onClick={list.more}>Muat lagi</Button>
      )}
    </>
  );
}

export const head = 'px-4 py-3 text-sm font-semibold text-muted-foreground';
export const link = 'inline-flex min-h-12 min-w-12 items-center rounded-md font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

export function StoreDirectory({ onAccessLost }: Props) {
  const wide = useWide();
  const search = useSearch();
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const list = usePagedList<Store>(
    (cursor) => api.request('listAdminStores', {
      query: {
        q: search.q, cursor,
        status: (status || undefined) as Store['status'] | undefined,
        plan: (plan || undefined) as Plan | undefined,
      },
    }),
    `${search.q}|${status}|${plan}`,
    onAccessLost,
  );
  const paged = useClientPagination(list.items, 10);
  const [previewStoreId, setPreviewStoreId] = useState<string | null>(null);
  const activeCount = list.items.filter((s) => s.status === 'aktif').length;
  const paidCount = list.items.filter((s) => s.plan !== 'pemula').length;

  useAdminRefresh({
    onRefresh: list.reload,
    loading: list.loading,
  });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard icon={StoreIcon} label="Toko dimuat" value={list.items.length} hint="Sesuai filter saat ini" tone="primary" />
        <AdminStatCard icon={CheckCircle2} label="Status aktif" value={activeCount} hint="Dari daftar dimuat" tone="success" />
        <AdminStatCard icon={Crown} label="Paket berbayar" value={paidCount} hint="Pedagang & Juragan" tone="warning" />
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-col gap-2.5 border-b bg-card p-4 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-sm">
            <label htmlFor="admin-store-search" className="sr-only">Cari toko</label>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="admin-store-search"
              type="search"
              autoComplete="off"
              placeholder="Cari nama, link toko, atau nomor HP pemilik…"
              title="Cari toko berdasarkan nama toko, link toko, atau nomor HP pemilik"
              value={search.text}
              onChange={(event) => {
                search.setText(event.target.value);
                paged.setPage(1);
              }}
              className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {search.text && (
              <button
                type="button"
                onClick={() => {
                  search.setText('');
                  paged.setPage(1);
                }}
                aria-label="Hapus pencarian"
                className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <div className="sm:w-40">
              <label htmlFor="admin-store-status" className="sr-only">Status toko</label>
              <select
                id="admin-store-status"
                title="Saring toko berdasarkan status"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  paged.setPage(1);
                }}
                className="h-12 w-full cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                <option value="">Semua status</option>
                {STORE_STATUSES.map((value) => (
                  <option key={value} value={value}>{STATUS_LABEL[value]}</option>
                ))}
              </select>
            </div>

            <div className="sm:w-40">
              <label htmlFor="admin-store-plan" className="sr-only">Paket toko</label>
              <select
                id="admin-store-plan"
                title="Saring toko berdasarkan paket"
                value={plan}
                onChange={(event) => {
                  setPlan(event.target.value);
                  paged.setPage(1);
                }}
                className="h-12 w-full cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                <option value="">Semua paket</option>
                {(Object.keys(PLAN_LABELS) as Plan[]).map((value) => (
                  <option key={value} value={value}>{PLAN_LABELS[value]}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {wide ? paged.pageItems.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar toko</caption>
              <thead className="border-b bg-surface"><tr>
                {['Toko', 'Pemilik', 'Pasar', 'Paket', 'Status', 'Daftar'].map((name) => (
                  <th key={name} scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">{name}</th>
                ))}
                <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
              </tr></thead>
              <tbody className="divide-y">
                {paged.pageItems.map((store) => (
                  <tr key={store.id} className="transition-colors hover:bg-surface/80">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setPreviewStoreId(store.id)}
                        className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong">
                          {initials(store.name)}
                        </span>
                        <span>
                          <span className="block">{store.name}</span>
                          <span className="block text-xs font-normal text-muted-foreground">/{store.slug}</span>
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-sm">{store.owner ? <>{store.owner.name}<span className="block text-xs text-muted-foreground">{store.owner.phone}</span></> : '-'}</td>
                    <td className="px-4 py-2.5 text-sm">{store.marketName ?? '-'}</td>
                    <td className="px-4 py-2.5"><Badge tone={PLAN_TONE[store.plan]}>{PLAN_LABELS[store.plan]}</Badge></td>
                    <td className="px-4 py-2.5"><Badge tone={store.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[store.status]}</Badge></td>
                    <td className="px-4 py-2.5 text-sm tabular-nums text-muted-foreground">{formatTime(store.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Pratinjau ${store.name}`}
                        title="Pratinjau detail"
                        onClick={() => setPreviewStoreId(store.id)}
                        className="text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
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
            {paged.pageItems.map((store) => (
              <li key={store.id}>
                <button
                  type="button"
                  onClick={() => setPreviewStoreId(store.id)}
                  className="block min-h-14 w-full cursor-pointer p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="block truncate font-bold">{store.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">{store.owner?.name ?? '-'} · {store.marketName ?? '-'}</span>
                  <span className="mt-1.5 flex gap-2">
                    <Badge tone={PLAN_TONE[store.plan]}>{PLAN_LABELS[store.plan]}</Badge>
                    <Badge tone={store.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[store.status]}</Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {list.loading && list.items.length === 0 && <div className="p-4"><StatusBlock kind="loading" title="Memuat toko…" /></div>}
        {!list.loading && list.error === undefined && list.items.length === 0 && <div className="p-4"><StatusBlock kind="empty" title="Tidak ada toko yang cocok." /></div>}
        {list.error !== undefined && <div className="p-4"><ErrorBlock error={list.error} onRetry={list.retry} retrying={list.loading} /></div>}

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
          hasMoreServer={Boolean(list.cursor && list.error === undefined)}
          loadingMore={list.loading}
          onLoadMoreServer={list.more}
        />
      </div>

      <StorePreviewDrawer
        storeId={previewStoreId}
        onClose={() => setPreviewStoreId(null)}
        onAccessLost={onAccessLost}
      />
    </div>
  );
}

export function UserDirectory({ onAccessLost }: Props) {
  const wide = useWide();
  const search = useSearch();
  const list = usePagedList<User>(
    (cursor) => api.request('listAdminUsers', { query: { q: search.q, cursor } }),
    `${search.q}`,
    onAccessLost,
  );
  const paged = useClientPagination(list.items, 10);
  const [previewUserId, setPreviewUserId] = useState<string | null>(null);
  const adminCount = list.items.filter((u) => u.isPlatformAdmin).length;
  const withStoreCount = list.items.filter((u) => u.storeCount > 0).length;

  useAdminRefresh({
    onRefresh: list.reload,
    loading: list.loading,
  });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard icon={Users} label="Pengguna dimuat" value={list.items.length} hint="Sesuai pencarian" tone="primary" />
        <AdminStatCard icon={StoreIcon} label="Punya toko" value={withStoreCount} hint="Pemilik atau staf toko" tone="success" />
        <AdminStatCard icon={ShieldCheck} label="Admin platform" value={adminCount} hint="Dari daftar dimuat" tone="warning" />
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card p-4">
          <div className="relative w-full sm:max-w-sm">
            <label htmlFor="admin-user-search" className="sr-only">Cari pengguna</label>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="admin-user-search"
              type="search"
              autoComplete="off"
              placeholder="Cari nama atau nomor HP…"
              title="Cari pengguna berdasarkan nama atau nomor HP"
              value={search.text}
              onChange={(event) => {
                search.setText(event.target.value);
                paged.setPage(1);
              }}
              className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {search.text && (
              <button
                type="button"
                onClick={() => {
                  search.setText('');
                  paged.setPage(1);
                }}
                aria-label="Hapus pencarian"
                className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>
        </div>

        {wide ? paged.pageItems.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar pengguna</caption>
              <thead className="border-b bg-surface"><tr>
                {['Nama', 'Nomor HP', 'Toko', 'Peran', 'Daftar', 'Aksi'].map((name) => (
                  <th
                    key={name}
                    scope="col"
                    className={`px-4 py-3 text-xs font-bold text-muted-foreground ${name === 'Aksi' ? 'text-right' : ''}`}
                  >
                    {name}
                  </th>
                ))}
              </tr></thead>
              <tbody className="divide-y">
                {paged.pageItems.map((user) => (
                  <tr key={user.id} className="transition-colors hover:bg-surface/80">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setPreviewUserId(user.id)}
                        className="flex min-h-12 items-center gap-3 rounded-lg text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong">
                          {initials(user.name)}
                        </span>
                        <span>{user.name}</span>
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-sm tabular-nums">{user.phone}</td>
                    <td className="px-4 py-2.5 text-sm tabular-nums">{user.storeCount}</td>
                    <td className="px-4 py-2.5">{user.isPlatformAdmin ? <Badge tone="warning">Admin</Badge> : '-'}</td>
                    <td className="px-4 py-2.5 text-sm tabular-nums text-muted-foreground">{formatTime(user.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Lihat pratinjau ${user.name}`}
                        onClick={() => setPreviewUserId(user.id)}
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
            {paged.pageItems.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => setPreviewUserId(user.id)}
                  className="block w-full min-h-14 p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="block truncate font-bold">{user.name}</span>
                  <span className="block text-sm text-muted-foreground">{user.phone} · {user.storeCount} toko</span>
                  {user.isPlatformAdmin && <Badge tone="warning" className="mt-1">Admin</Badge>}
                </button>
              </li>
            ))}
          </ul>
        )}

        {list.loading && list.items.length === 0 && <div className="p-4"><StatusBlock kind="loading" title="Memuat pengguna…" /></div>}
        {!list.loading && list.error === undefined && list.items.length === 0 && <div className="p-4"><StatusBlock kind="empty" title="Tidak ada pengguna yang cocok." /></div>}
        {list.error !== undefined && <div className="p-4"><ErrorBlock error={list.error} onRetry={list.retry} retrying={list.loading} /></div>}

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
          hasMoreServer={Boolean(list.cursor && list.error === undefined)}
          loadingMore={list.loading}
          onLoadMoreServer={list.more}
        />
      </div>

      <UserPreviewDrawer
        userId={previewUserId}
        onClose={() => setPreviewUserId(null)}
        onAccessLost={onAccessLost}
      />
    </div>
  );
}

function useDetail<T>(load: () => Promise<T>, key: string, onAccessLost: (error: unknown) => void) {
  const state = useLoad(load, key);
  const lost = isAccessLost(state.error);
  useEffect(() => { if (lost) onAccessLost(state.error); }, [lost, state.error, onAccessLost]);
  return { ...state, lost };
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'PG';
}

/** Asks for a mandatory reason before the store's status changes, since the owner sees it and it goes to the audit log. */
function StatusDialog({ nextStatus, onConfirm, onCancel }: {
  nextStatus: 'aktif' | 'nonaktif'; onConfirm: (reason: string) => Promise<void>; onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const valid = reason.trim().length >= 3;

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setFormError(undefined);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden onClick={() => !saving && onCancel()} className="fixed inset-0 bg-foreground/50 backdrop-blur-xs" />
      <div role="alertdialog" aria-modal="true" className="relative z-10 w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl">
        <h2 className="text-lg font-extrabold leading-snug">
          {nextStatus === 'nonaktif' ? 'Nonaktifkan toko ini?' : 'Aktifkan kembali toko ini?'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {nextStatus === 'nonaktif'
            ? 'Toko hilang dari pencarian dan peta pembeli. Pemilik tetap bisa masuk ke dashboard, dan diberi tahu lewat WhatsApp.'
            : 'Toko tampil lagi di pencarian dan peta pembeli. Pemiliknya diberi tahu lewat WhatsApp.'}
        </p>
        <div className="mt-4">
          <TextAreaField
            label="Alasan (wajib, akan dikirim ke pemilik dan tercatat di audit)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
            hint="Minimal 3 huruf."
          />
        </div>
        <FormError message={formError} />
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Batal</Button>
          <Button type="button" variant={nextStatus === 'nonaktif' ? 'destructive' : 'default'} loading={saving} disabled={!valid} onClick={submit}>
            Ya, {nextStatus === 'nonaktif' ? 'nonaktifkan' : 'aktifkan'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function StoreDetail({ storeId, onAccessLost }: Props & { storeId: string }) {
  const { data, error, loading, reload, lost, setData } = useDetail(
    () => api.request('getAdminStore', { params: { targetStoreId: storeId } }), `store-${storeId}`, onAccessLost);
  const [tab, setTab] = useState<'info' | 'billing' | 'support' | 'reviews'>('info');
  const [statusDialog, setStatusDialog] = useState<'aktif' | 'nonaktif' | null>(null);

  if (data) {
    const activePlan = data.effectivePlan ?? data.plan;
    const ownerWa = data.owner?.phone
      ? (() => {
          const digits = data.owner.phone.replace(/\D/g, '');
          return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
        })()
      : null;

    return (
      <div className="space-y-5">
        {/* Store Header + Compact Metrics */}
        <section aria-label="Profil toko" className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span
                aria-hidden
                className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-base font-extrabold text-primary-strong"
              >
                {initials(data.name)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-extrabold tracking-tight break-words sm:text-2xl">{data.name}</h2>
                  <Badge tone={data.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[data.status]}</Badge>
                  <Badge tone={PLAN_TONE[activePlan]}>{PLAN_LABELS[activePlan]}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  /{data.slug} · {data.marketName ?? 'Pasar belum diisi'}{data.stall ? ` · Lapak ${data.stall}` : ''}
                </p>
                <div className="mt-1">
                  <RatingBadge average={data.rating.average} count={data.rating.count} />
                </div>
                {data.status === 'nonaktif' && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Nonaktif {data.deactivatedBy === 'sistem' ? 'otomatis oleh sistem' : 'oleh admin'}
                    {data.deactivationReason ? `: ${data.deactivationReason}` : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="flex w-full flex-col gap-3 lg:w-auto lg:items-end">
              <div className="grid w-full grid-cols-3 divide-x rounded-xl border bg-surface/60 text-center lg:w-auto">
                <div className="px-3 py-2.5 sm:px-4">
                  <p className="text-xs text-muted-foreground">Anggota</p>
                  <p className="mt-0.5 text-sm font-extrabold tabular-nums">{data.memberCount} org</p>
                </div>
                <div className="px-3 py-2.5 sm:px-4">
                  <p className="text-xs text-muted-foreground">Produk</p>
                  <p className="mt-0.5 text-sm font-extrabold tabular-nums">{data.productCount}</p>
                </div>
                <div className="px-3 py-2.5 sm:px-4">
                  <p className="text-xs text-muted-foreground">Pesanan</p>
                  <p className="mt-0.5 text-sm font-extrabold">{data.acceptsOnlineOrders ? 'Aktif' : 'Nonaktif'}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center lg:justify-end">
                <Button asChild variant="ghost" className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto">
                  <Link href={`/admin/audit?storeId=${data.id}`}>
                    <ShieldAlert aria-hidden className="size-3.5 text-primary-strong" />
                    Catatan audit
                  </Link>
                </Button>
                <Button asChild variant="ghost" className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto">
                  <Link href={`/${data.slug}`} target="_blank" rel="noreferrer">
                    <ExternalLink aria-hidden className="size-3.5" />
                    Buka toko
                  </Link>
                </Button>
                {ownerWa && (
                  <Button asChild variant="ghost" className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto">
                    <a href={`https://wa.me/${ownerWa}`} target="_blank" rel="noreferrer">
                      <MessageCircle aria-hidden className="size-3.5 text-success-strong" />
                      Chat pemilik
                    </a>
                  </Button>
                )}
                {data.status === 'aktif' ? (
                  <Button
                    type="button" variant="ghost"
                    className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-destructive hover:bg-surface sm:w-auto"
                    onClick={() => setStatusDialog('nonaktif')}
                  >
                    <ShieldOff aria-hidden className="size-3.5" />
                    Nonaktifkan toko
                  </Button>
                ) : (
                  <Button
                    type="button" variant="ghost"
                    className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto"
                    onClick={() => setStatusDialog('aktif')}
                  >
                    <Power aria-hidden className="size-3.5 text-success-strong" />
                    Aktifkan toko
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>

        {statusDialog && (
          <StatusDialog
            nextStatus={statusDialog}
            onCancel={() => setStatusDialog(null)}
            onConfirm={async (reason) => {
              const updated = await api.request('setAdminStoreStatus', { params: { targetStoreId: storeId }, body: { status: statusDialog, reason } });
              setData(updated);
              setStatusDialog(null);
            }}
          />
        )}

        <div className="overflow-x-auto pb-1">
          <AdminTabs
            ariaLabel="Detail dan pengelolaan toko"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'info', label: 'Informasi Toko', icon: StoreIcon },
              { id: 'billing', label: 'Paket & Tagihan', icon: Crown },
              { id: 'support', label: 'Akses Support', icon: Lock },
              { id: 'reviews', label: 'Rating & Ulasan', icon: Star },
            ]}
          />
        </div>

        {tab === 'info' && (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <section aria-labelledby="store-info-heading" className="rounded-2xl border bg-card p-5 shadow-card sm:p-6 lg:col-span-7">
              <h3 id="store-info-heading" className="border-b pb-3 text-base font-extrabold">Identitas &amp; Lokasi Lapak</h3>
              <dl className="mt-2 divide-y text-sm">
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-muted-foreground">Link toko</dt>
                  <dd className="font-bold break-all">/{data.slug}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-muted-foreground">Pasar &amp; Lapak</dt>
                  <dd className="text-right font-semibold">{data.marketName ?? '-'}{data.stall ? ` (${data.stall})` : ''}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-muted-foreground">Pesanan online</dt>
                  <dd>
                    <Badge tone={data.acceptsOnlineOrders ? 'success' : 'neutral'}>
                      {data.acceptsOnlineOrders ? 'Menerima pesanan' : 'Nonaktif'}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-muted-foreground">Terdaftar</dt>
                  <dd className="text-right font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
                </div>
              </dl>
            </section>

            <section aria-labelledby="store-owner-heading" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6 lg:col-span-5">
              <div className="flex items-center gap-2 border-b pb-3">
                <UserIcon aria-hidden className="size-4 text-primary-strong" />
                <h3 id="store-owner-heading" className="text-base font-extrabold">Pemilik &amp; Paket Berlaku</h3>
              </div>
              <dl className="divide-y text-sm">
                <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                  <dt className="text-muted-foreground">Pemilik</dt>
                  <dd className="text-right font-semibold">
                    {data.owner ? (
                      <Link href={`/admin/pengguna/${data.owner.id}`} className="inline-flex min-h-12 items-center text-primary-strong underline-offset-4 hover:underline">
                        {data.owner.name} ({data.owner.phone})
                      </Link>
                    ) : '-'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                  <dt className="text-muted-foreground">Paket berlaku</dt>
                  <dd className="text-right font-semibold">{planLine(data, formatTime)}</dd>
                </div>
              </dl>
              <p className="rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
                Data keuangan toko tidak ditampilkan di sini. Membuka halaman ini tercatat otomatis di catatan audit.
              </p>
            </section>
          </div>
        )}

        {tab === 'billing' && (
          <SubscriptionPanel
            storeId={data.id}
            onAccessLost={onAccessLost}
            onChanged={(next) => setData({ ...data, plan: next.plan, trialEndsAt: next.trialEndsAt, periodEndsAt: next.periodEndsAt, effectivePlan: next.effectivePlan })}
          />
        )}

        {tab === 'support' && (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <SupportAccessPanel storeId={data.id} onAccessLost={onAccessLost} />
          </div>
        )}

        {tab === 'reviews' && <StoreReviewsPanel storeId={data.id} />}
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat toko…" />;
}

type AdminReview = ResponseOf<'listAdminStoreReviews'>['items'][number];

/** Asks for a mandatory reason before deleting a review, since it goes to the audit log. */
function DeleteReviewDialog({ onConfirm, onCancel }: { onConfirm: (reason: string) => Promise<void>; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const valid = reason.trim().length >= 3;

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setFormError(undefined);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden onClick={() => !saving && onCancel()} className="fixed inset-0 bg-foreground/50 backdrop-blur-xs" />
      <div role="alertdialog" aria-modal="true" className="relative z-10 w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl">
        <h2 className="text-lg font-extrabold leading-snug">Hapus ulasan ini?</h2>
        <p className="mt-1 text-sm text-muted-foreground">Ulasan akan hilang dari halaman toko. Tindakan ini tercatat di audit.</p>
        <div className="mt-4">
          <TextAreaField
            label="Alasan (wajib, tercatat di audit)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
            hint="Minimal 3 huruf."
          />
        </div>
        <FormError message={formError} />
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Batal</Button>
          <Button type="button" variant="destructive" loading={saving} disabled={!valid} onClick={submit}>Ya, hapus</Button>
        </div>
      </div>
    </div>
  );
}

function StoreReviewsPanel({ storeId }: { storeId: string }) {
  const [items, setItems] = useState<AdminReview[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async (cursorValue?: string) => {
    const more = Boolean(cursorValue);
    if (more) setLoadingMore(true); else setLoading(true);
    setError(null);
    try {
      const page = await api.request('listAdminStoreReviews', { params: { targetStoreId: storeId }, query: cursorValue ? { cursor: cursorValue } : {} });
      setItems((prev) => (more ? [...(prev ?? []), ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err);
    } finally {
      if (more) setLoadingMore(false); else setLoading(false);
    }
  }, [storeId]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <StatusBlock kind="loading" title="Memuat ulasan…" />;
  if (error && items === null) return <ErrorBlock error={error} onRetry={() => void load()} />;
  if (!items || items.length === 0) {
    return <StatusBlock kind="empty" title="Belum ada ulasan" description="Pembeli belum memberi rating untuk toko ini." />;
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card px-5 shadow-card">
        {items.map((review) => (
          <li key={review.id} className="flex items-start justify-between gap-3 py-4 first:pt-5 last:pb-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-foreground">{review.buyerName}</p>
                <span className="text-xs tabular-nums text-muted-foreground">{review.buyerPhone}</span>
              </div>
              <div className="mt-1"><StarRow value={review.rating} /></div>
              {review.comment && <p className="mt-2 text-sm leading-relaxed text-foreground">{review.comment}</p>}
              <p className="mt-1 text-xs text-muted-foreground">{formatTime(review.createdAt)}</p>
            </div>
            <Button
              type="button" variant="ghost"
              className="shrink-0 border border-border bg-card text-xs text-destructive hover:bg-surface"
              onClick={() => setDeleting(review.id)}
            >
              Hapus
            </Button>
          </li>
        ))}
      </ul>
      {cursor && (
        <Button type="button" variant="ghost" loading={loadingMore} onClick={() => void load(cursor)}
          className="w-full border border-border bg-card text-foreground hover:bg-surface">
          Muat ulasan lainnya
        </Button>
      )}
      {deleting && (
        <DeleteReviewDialog
          onCancel={() => setDeleting(null)}
          onConfirm={async (reason) => {
            await api.request('deleteAdminStoreReview', { params: { targetStoreId: storeId, reviewId: deleting }, body: { reason } });
            setItems((prev) => (prev ?? []).filter((r) => r.id !== deleting));
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

export function UserDetail({ userId, onAccessLost }: Props & { userId: string }) {
  const { data, error, loading, reload, lost } = useDetail(
    () => api.request('getAdminUser', { params: { userId } }), `user-${userId}`, onAccessLost);
  const [storeSearch, setStoreSearch] = useState('');

  if (data) {
    const needle = storeSearch.trim().toLowerCase();
    const visibleMemberships = needle
      ? data.memberships.filter((m) => m.storeName.toLowerCase().includes(needle))
      : data.memberships;

    return (
      <div className="space-y-5">
        {/* Profile Header Card */}
        <section aria-label="Profil pengguna" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <span
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-lg font-extrabold text-primary-strong"
            >
              {initials(data.name)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold tracking-tight break-words sm:text-2xl">{data.name}</h2>
                <Badge tone={data.isPlatformAdmin ? 'warning' : 'neutral'}>
                  {data.isPlatformAdmin ? 'Admin BakulanKu' : 'Pengguna'}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Terdaftar sejak {formatTime(data.createdAt)}
              </p>
            </div>
          </div>

          <div className="grid w-full grid-cols-2 divide-x rounded-xl border bg-surface/60 text-center sm:w-auto">
            <div className="px-4 py-2.5">
              <p className="text-xs text-muted-foreground">Toko terhubung</p>
              <p className="mt-0.5 text-sm font-extrabold tabular-nums">{data.memberships.length} lapak</p>
            </div>
            <div className="px-4 py-2.5">
              <p className="text-xs text-muted-foreground">Peran sistem</p>
              <p className="mt-0.5 text-sm font-extrabold">{data.isPlatformAdmin ? 'Admin' : 'Pengguna'}</p>
            </div>
          </div>
        </section>

        {/* 2-Column Detail Grid */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <section aria-labelledby="user-account-heading" className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-card lg:col-span-5">
            <div>
              <h3 id="user-account-heading" className="border-b pb-3 text-base font-extrabold">Informasi Akun</h3>
              <dl className="mt-2 divide-y">
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <Phone aria-hidden className="size-4 shrink-0 text-primary-strong" />
                    Nomor HP
                  </dt>
                  <dd className="font-bold tabular-nums">{data.phone}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <ShieldCheck aria-hidden className="size-4 shrink-0 text-primary-strong" />
                    Admin BakulanKu
                  </dt>
                  <dd className="font-bold">{data.isPlatformAdmin ? 'Ya' : 'Bukan'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3 last:pb-0">
                  <dt className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <Calendar aria-hidden className="size-4 shrink-0 text-primary-strong" />
                    Terdaftar
                  </dt>
                  <dd className="text-right text-sm font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
                </div>
              </dl>
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
              <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
              <span>Nomor HP disamarkan demi privasi. Membuka halaman ini tercatat di catatan audit.</span>
            </div>
          </section>

          <section aria-labelledby="user-stores-heading" className="overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-4">
              <div className="flex items-center gap-2">
                <StoreIcon aria-hidden className="size-4 text-primary-strong" />
                <h3 id="user-stores-heading" className="text-base font-extrabold">Toko Terhubung</h3>
              </div>
              <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-foreground">
                {data.memberships.length} lapak
              </span>
            </div>

            {data.memberships.length > 5 && (
              <div className="border-b bg-surface/50 px-5 py-3">
                <TextField
                  subtle
                  label="Cari toko"
                  type="search"
                  placeholder="Nama lapak…"
                  value={storeSearch}
                  onChange={(e) => setStoreSearch(e.target.value)}
                />
              </div>
            )}

            {data.memberships.length === 0 ? (
              <div className="p-5">
                <StatusBlock kind="empty" title="Belum terhubung ke toko mana pun." />
              </div>
            ) : visibleMemberships.length === 0 ? (
              <div className="p-5">
                <StatusBlock kind="empty" title="Toko tidak ditemukan" description="Coba kata pencarian yang lain." />
              </div>
            ) : (
              <ul className="divide-y">
                {visibleMemberships.map((m) => (
                  <li key={`${m.storeId}-${m.role}`}>
                    <Link
                      href={`/admin/toko/${m.storeId}`}
                      className="flex min-h-14 items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-surface/80 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden
                          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
                        >
                          <StoreIcon className="size-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-foreground">{m.storeName}</span>
                          <span className="block text-xs text-muted-foreground">Ketuk untuk membuka detail lapak</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone={m.role === 'pemilik' ? 'success' : 'neutral'}>{ROLE_LABEL[m.role]}</Badge>
                        <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengguna…" />;
}

function StorePreviewDrawer({
  storeId,
  onClose,
  onAccessLost,
}: {
  storeId: string | null;
  onClose: () => void;
  onAccessLost: (error: unknown) => void;
}) {
  return (
    <PreviewDrawer
      open={storeId !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Pratinjau Toko"
      subtitle="Ringkasan informasi lapak, langganan, dan akses dukungan."
      footer={
        storeId ? (
          <div className="grid w-full grid-cols-2 gap-2.5">
            <Button asChild variant="outline" className="gap-1.5 text-sm">
              <Link href={`/admin/audit?storeId=${storeId}`}>
                <ShieldAlert aria-hidden className="size-4 text-primary-strong" />
                Catatan audit
              </Link>
            </Button>
            <Button asChild className="gap-1.5 text-sm">
              <Link href={`/admin/toko/${storeId}`}>
                <ExternalLink aria-hidden className="size-4" />
                Buka penuh
              </Link>
            </Button>
          </div>
        ) : undefined
      }
    >
      {storeId && <StorePreviewBody storeId={storeId} onAccessLost={onAccessLost} />}
    </PreviewDrawer>
  );
}

function StorePreviewBody({
  storeId,
  onAccessLost,
}: {
  storeId: string;
  onAccessLost: (error: unknown) => void;
}) {
  const { data, error, loading, reload, lost } = useDetail(
    () => api.request('getAdminStore', { params: { targetStoreId: storeId } }),
    `store-${storeId}`,
    onAccessLost,
  );

  if (data) {
    const activePlan = data.effectivePlan ?? data.plan;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border bg-surface/60 p-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-base font-extrabold text-primary-strong"
          >
            {initials(data.name)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold tracking-tight">{data.name}</h3>
              <Badge tone={data.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[data.status]}</Badge>
              <Badge tone={PLAN_TONE[activePlan]}>{PLAN_LABELS[activePlan]}</Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              /{data.slug} · {data.marketName ?? 'Pasar belum diisi'}{data.stall ? ` · Lapak ${data.stall}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">Anggota lapak</p>
            <p className="mt-1 text-base font-extrabold">{data.memberCount} orang</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">Produk di katalog</p>
            <p className="mt-1 text-base font-extrabold">{data.productCount} produk</p>
          </div>
        </div>

        <dl className="divide-y rounded-2xl border bg-card px-4">
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Link toko</dt>
            <dd className="font-bold break-all">/{data.slug}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Pemilik</dt>
            <dd className="text-right font-semibold">
              {data.owner ? `${data.owner.name} (${data.owner.phone})` : '-'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Pesanan online</dt>
            <dd className="font-semibold">{data.acceptsOnlineOrders ? 'Diterima' : 'Tidak diterima'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Paket aktif</dt>
            <dd className="text-right text-sm font-semibold">{planLine(data, formatTime)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Terdaftar</dt>
            <dd className="text-right text-sm font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
          </div>
        </dl>

        <div className="flex items-start gap-2.5 rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
          <span>
            Pratinjau bersifat baca-saja dan tercatat di audit. Untuk mengubah langganan atau membuka akses support, klik <strong>Buka halaman penuh</strong> di bawah.
          </span>
        </div>
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat toko…" />;
}

function UserPreviewDrawer({
  userId,
  onClose,
  onAccessLost,
}: {
  userId: string | null;
  onClose: () => void;
  onAccessLost: (error: unknown) => void;
}) {
  return (
    <PreviewDrawer
      open={userId !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Pratinjau Pengguna"
      subtitle="Informasi akun dan daftar toko terhubung."
      footer={
        userId ? (
          <div className="grid w-full grid-cols-2 gap-2.5">
            <Button type="button" variant="outline" onClick={onClose}>
              Tutup
            </Button>
            <Button asChild className="gap-1.5 text-sm">
              <Link href={`/admin/pengguna/${userId}`}>
                <ExternalLink aria-hidden className="size-4" />
                Buka penuh
              </Link>
            </Button>
          </div>
        ) : undefined
      }
    >
      {userId && <UserPreviewBody userId={userId} onAccessLost={onAccessLost} />}
    </PreviewDrawer>
  );
}

function UserPreviewBody({
  userId,
  onAccessLost,
}: {
  userId: string;
  onAccessLost: (error: unknown) => void;
}) {
  const { data, error, loading, reload, lost } = useDetail(
    () => api.request('getAdminUser', { params: { userId } }),
    `user-${userId}`,
    onAccessLost,
  );

  if (data) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border bg-surface/60 p-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-base font-extrabold text-primary-strong"
          >
            {initials(data.name)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold tracking-tight">{data.name}</h3>
              <Badge tone={data.isPlatformAdmin ? 'warning' : 'neutral'}>
                {data.isPlatformAdmin ? 'Admin BakulanKu' : 'Pengguna'}
              </Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Terdaftar {formatTime(data.createdAt)} · {data.memberships.length} toko terhubung
            </p>
          </div>
        </div>

        <dl className="divide-y rounded-2xl border bg-card px-4">
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Nomor HP</dt>
            <dd className="font-bold tabular-nums">{data.phone}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Admin BakulanKu</dt>
            <dd className="font-bold">{data.isPlatformAdmin ? 'Ya' : 'Bukan'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Terdaftar</dt>
            <dd className="text-right text-sm font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
          </div>
        </dl>

        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between gap-2 border-b pb-3">
            <span className="text-sm font-extrabold">Toko Terhubung</span>
            <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-foreground">
              {data.memberships.length}
            </span>
          </div>
          {data.memberships.length === 0 ? (
            <div className="mt-3">
              <StatusBlock kind="empty" title="Belum terhubung ke toko mana pun." />
            </div>
          ) : (
            <ul className="mt-2 divide-y">
              {data.memberships.map((m) => (
                <li key={`${m.storeId}-${m.role}`}>
                  <Link
                    href={`/admin/toko/${m.storeId}`}
                    className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="truncate font-bold">{m.storeName}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge tone={m.role === 'pemilik' ? 'success' : 'neutral'}>{ROLE_LABEL[m.role]}</Badge>
                      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
          <span>Nomor HP disamarkan demi privasi. Membuka pratinjau ini tercatat di catatan audit.</span>
        </div>
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengguna…" />;
}

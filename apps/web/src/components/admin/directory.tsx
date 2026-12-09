'use client';

import { PLAN_LABELS, STORE_ROLES, STORE_STATUSES, type Plan } from '@bakulanku/shared';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { SubscriptionPanel } from './subscription-panel';
import { SupportAccessPanel } from './support-access';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, type ResponseOf } from '@/lib/api';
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
  return { items, cursor, loading, error, more: () => load(cursor ?? undefined), retry: () => load(cursor ?? undefined) };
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
  return (
    <>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_1fr_1fr]">
        <TextField label="Cari toko" hint="Nama, link toko, atau nomor HP pemilik" type="search" autoComplete="off"
          value={search.text} onChange={(event) => search.setText(event.target.value)} />
        <SelectField label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">Semua</option>
          {STORE_STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABEL[value]}</option>)}
        </SelectField>
        <SelectField label="Paket" value={plan} onChange={(event) => setPlan(event.target.value)}>
          <option value="">Semua</option>
          {(Object.keys(PLAN_LABELS) as Plan[]).map((value) => <option key={value} value={value}>{PLAN_LABELS[value]}</option>)}
        </SelectField>
      </div>

      {wide ? list.items.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-lg border bg-card">
          <table className="w-full text-left">
            <caption className="sr-only">Daftar toko</caption>
            <thead className="border-b"><tr>
              {['Toko', 'Pemilik', 'Pasar', 'Paket', 'Status', 'Daftar'].map((name) => <th key={name} scope="col" className={head}>{name}</th>)}
            </tr></thead>
            <tbody className="divide-y">
              {list.items.map((store) => (
                <tr key={store.id} className="hover:bg-accent">
                  <td className="px-4 py-1">
                    <Link href={`/admin/toko/${store.id}`} className={link}>{store.name}</Link>
                    <span className="block text-sm text-muted-foreground">/{store.slug}</span>
                  </td>
                  <td className="px-4 py-2">{store.owner ? <>{store.owner.name}<span className="block text-sm text-muted-foreground">{store.owner.phone}</span></> : '-'}</td>
                  <td className="px-4 py-2">{store.marketName ?? '-'}</td>
                  <td className="px-4 py-2"><Badge tone={PLAN_TONE[store.plan]}>{PLAN_LABELS[store.plan]}</Badge></td>
                  <td className="px-4 py-2"><Badge tone={store.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[store.status]}</Badge></td>
                  <td className="px-4 py-2 text-sm text-muted-foreground">{formatTime(store.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {list.items.map((store) => (
            <li key={store.id}>
              <Link href={`/admin/toko/${store.id}`} className="block min-h-14 rounded-lg border bg-card p-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                <span className="block truncate font-bold">{store.name}</span>
                <span className="block truncate text-sm text-muted-foreground">{store.owner?.name ?? '-'} · {store.marketName ?? '-'}</span>
                <span className="mt-1 flex gap-2">
                  <Badge tone={PLAN_TONE[store.plan]}>{PLAN_LABELS[store.plan]}</Badge>
                  <Badge tone={store.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[store.status]}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ListFooter list={list} empty="Tidak ada toko yang cocok." noun="toko" />
    </>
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
  return (
    <>
      <div className="lg:max-w-xl">
        <TextField label="Cari pengguna" hint="Nama atau nomor HP" type="search" autoComplete="off"
          value={search.text} onChange={(event) => search.setText(event.target.value)} />
      </div>
      {wide ? list.items.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-lg border bg-card">
          <table className="w-full text-left">
            <caption className="sr-only">Daftar pengguna</caption>
            <thead className="border-b"><tr>
              {['Nama', 'Nomor HP', 'Toko', 'Peran', 'Daftar'].map((name) => <th key={name} scope="col" className={head}>{name}</th>)}
            </tr></thead>
            <tbody className="divide-y">
              {list.items.map((user) => (
                <tr key={user.id} className="hover:bg-accent">
                  <td className="px-4 py-1"><Link href={`/admin/pengguna/${user.id}`} className={link}>{user.name}</Link></td>
                  <td className="px-4 py-2">{user.phone}</td>
                  <td className="px-4 py-2">{user.storeCount}</td>
                  <td className="px-4 py-2">{user.isPlatformAdmin ? <Badge tone="warning">Admin</Badge> : '-'}</td>
                  <td className="px-4 py-2 text-sm text-muted-foreground">{formatTime(user.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {list.items.map((user) => (
            <li key={user.id}>
              <Link href={`/admin/pengguna/${user.id}`} className="block min-h-14 rounded-lg border bg-card p-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                <span className="block truncate font-bold">{user.name}</span>
                <span className="block text-sm text-muted-foreground">{user.phone} · {user.storeCount} toko</span>
                {user.isPlatformAdmin && <Badge tone="warning" className="mt-1">Admin</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ListFooter list={list} empty="Tidak ada pengguna yang cocok." noun="pengguna" />
    </>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="mt-4 grid gap-x-8 gap-y-3 rounded-lg border bg-card p-4 sm:grid-cols-[max-content_minmax(0,1fr)]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>
          <dd className="font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function useDetail<T>(load: () => Promise<T>, key: string, onAccessLost: (error: unknown) => void) {
  const state = useLoad(load, key);
  const lost = isAccessLost(state.error);
  useEffect(() => { if (lost) onAccessLost(state.error); }, [lost, state.error, onAccessLost]);
  return { ...state, lost };
}

export function StoreDetail({ storeId, onAccessLost }: Props & { storeId: string }) {
  const { data, error, loading, reload, lost, setData } = useDetail(
    () => api.request('getAdminStore', { params: { targetStoreId: storeId } }), `store-${storeId}`, onAccessLost);
  if (data) {
    return (
      <>
        <Button asChild variant="outline"><Link href="/admin/toko">Kembali ke daftar toko</Link></Button>
        <h2 className="mt-4 text-xl font-extrabold">{data.name}</h2>
        <Facts rows={[
          ['Link toko', `/${data.slug}`],
          ['Lapak', data.stall ?? '-'],
          ['Pasar', data.marketName ?? '-'],
          ['Status', STATUS_LABEL[data.status]],
          ['Paket', planLine(data, formatTime)],
          ['Pesanan online', data.acceptsOnlineOrders ? 'Diterima' : 'Tidak diterima'],
          ['Pemilik', data.owner ? <Link href={`/admin/pengguna/${data.owner.id}`} className={link}>{data.owner.name} ({data.owner.phone})</Link> : '-'],
          ['Anggota', `${data.memberCount} orang`],
          ['Produk di katalog', `${data.productCount} produk`],
          ['Terdaftar', formatTime(data.createdAt)],
        ]} />
        <Button asChild variant="outline" className="mt-4"><Link href={`/admin/audit?storeId=${data.id}`}>Lihat catatan audit toko ini</Link></Button>
        <p className="mt-3 text-sm text-muted-foreground">Data keuangan toko tidak ditampilkan di sini. Membuka halaman ini tercatat di catatan audit.</p>
        <SubscriptionPanel storeId={data.id} onAccessLost={onAccessLost}
          onChanged={(next) => setData({ ...data, plan: next.plan, trialEndsAt: next.trialEndsAt, periodEndsAt: next.periodEndsAt, effectivePlan: next.effectivePlan })} />
        <SupportAccessPanel storeId={data.id} onAccessLost={onAccessLost} />
      </>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat toko…" />;
}

export function UserDetail({ userId, onAccessLost }: Props & { userId: string }) {
  const { data, error, loading, reload, lost } = useDetail(
    () => api.request('getAdminUser', { params: { userId } }), `user-${userId}`, onAccessLost);
  if (data) {
    return (
      <>
        <Button asChild variant="outline"><Link href="/admin/pengguna">Kembali ke daftar pengguna</Link></Button>
        <h2 className="mt-4 text-xl font-extrabold">{data.name}</h2>
        <Facts rows={[
          ['Nomor HP', data.phone],
          ['Admin BakulanKu', data.isPlatformAdmin ? 'Ya' : 'Bukan'],
          ['Terdaftar', formatTime(data.createdAt)],
        ]} />
        <h3 className="mt-6 text-lg font-bold">Toko</h3>
        {data.memberships.length === 0 ? <p className="mt-2 text-muted-foreground">Belum terhubung ke toko mana pun.</p> : (
          <ul className="mt-2 space-y-2">
            {data.memberships.map((m) => (
              <li key={`${m.storeId}-${m.role}`} className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3">
                <Link href={`/admin/toko/${m.storeId}`} className={link}>{m.storeName}</Link>
                <Badge>{ROLE_LABEL[m.role]}</Badge>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-muted-foreground">Nomor HP disamarkan. Membuka halaman ini tercatat di catatan audit.</p>
      </>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengguna…" />;
}

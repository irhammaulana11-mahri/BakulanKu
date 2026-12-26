'use client';

import { STORE_ROLES, STORE_STATUSES } from '@bakulanku/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { type ResponseOf } from '@/lib/api';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { useLoad } from '@/lib/use-load';

export type Store = ResponseOf<'listAdminStores'>['items'][number];
export type User = ResponseOf<'listAdminUsers'>['items'][number];
export interface Props { onAccessLost: (error: unknown) => void }

export const STATUS_LABEL: Record<(typeof STORE_STATUSES)[number], string> = { aktif: 'Aktif', nonaktif: 'Nonaktif' };
export const ROLE_LABEL: Record<(typeof STORE_ROLES)[number], string> = { pemilik: 'Pemilik', karyawan: 'Karyawan', pembeli: 'Pembeli' };
export const PLAN_TONE = { pemula: 'neutral', pedagang: 'warning', juragan: 'success' } as const;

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

export function useDetail<T>(load: () => Promise<T>, key: string, onAccessLost: (error: unknown) => void) {
  const state = useLoad(load, key);
  const lost = isAccessLost(state.error);
  useEffect(() => { if (lost) onAccessLost(state.error); }, [lost, state.error, onAccessLost]);
  return { ...state, lost };
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'PG';
}

'use client';

import type { REGISTRATION_STATUSES } from '@bakulanku/shared';
import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RegistrationTable } from '@/components/admin/registration-table';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { isAccessLost } from './access';
import { STATUS_LABELS, formatTime } from './labels';
import { RegistrationSheet } from './registration-sheet';

export type Registration = ResponseOf<'listRegistrations'>['items'][number];
type Status = (typeof REGISTRATION_STATUSES)[number];

const FILTERS: Status[] = ['menunggu_verifikasi', 'menunggu_otp', 'disetujui', 'ditolak'];

export function RegistrationQueue({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const [status, setStatus] = useState<Status>('menunggu_verifikasi');
  const [items, setItems] = useState<Registration[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();
  const [selected, setSelected] = useState<Registration>();
  const [notice, setNotice] = useState('');
  const wide = useWide();
  // Only the answer to the latest request may change the list (the filter can be tapped quickly).
  const latest = useRef(0);

  const load = useCallback(async (filter: Status, after?: string) => {
    const ticket = ++latest.current;
    setLoading(true);
    setError(undefined);
    if (!after) {
      setItems([]);
      setCursor(null);
    }
    try {
      const page = await api.request('listRegistrations', { query: { status: filter, cursor: after } });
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

  useEffect(() => void load(status), [load, status]);

  /** The decision was made, here or elsewhere: say so and bring the list up to date. */
  function decided(message: string, id?: string) {
    setSelected(undefined);
    setNotice(message);
    if (id) setItems((current) => current.filter((item) => item.id !== id));
    else void load(status);
  }

  // The last item of a page was decided but more are waiting: fetch them.
  useEffect(() => {
    if (!loading && error === undefined && items.length === 0 && cursor) void load(status);
  }, [loading, error, items.length, cursor, load, status]);

  return (
    <>
      <div role="group" aria-label="Saring menurut status" className="grid grid-cols-2 gap-2 lg:max-w-2xl lg:grid-cols-4">
        {FILTERS.map((filter) => (
          <Button
            key={filter}
            variant={filter === status ? 'default' : 'outline'}
            aria-pressed={filter === status}
            className="px-2 text-sm"
            onClick={() => {
              setNotice('');
              setStatus(filter);
            }}
          >
            {STATUS_LABELS[filter]}
          </Button>
        ))}
      </div>

      <p role="status" className="mt-4 rounded-lg border-2 border-success bg-card p-3 font-semibold empty:hidden">{notice}</p>

      {wide ? (
        items.length > 0 && (
          <RegistrationTable
            items={items}
            statusLabels={STATUS_LABELS}
            formatTime={formatTime}
            onSelect={(item) => {
              setNotice('');
              setSelected(item);
            }}
          />
        )
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  setNotice('');
                  setSelected(item);
                }}
                className="flex min-h-14 w-full items-center gap-3 rounded-lg border bg-card p-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{item.storeName}</span>
                  <span className="block truncate text-sm text-muted-foreground">{item.name} · {item.marketName}</span>
                  <span className="block text-sm text-muted-foreground">Daftar {formatTime(item.createdAt)}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {loading && items.length === 0 && <StatusBlock kind="loading" title="Memuat pendaftaran…" />}
      {!loading && error === undefined && items.length === 0 && !cursor && (
        <StatusBlock kind="empty" title="Belum ada pendaftaran di sini." />
      )}
      {error !== undefined && <ErrorBlock error={error} onRetry={() => load(status, cursor ?? undefined)} />}
      {cursor && error === undefined && items.length > 0 && (
        <Button variant="outline" className="mt-3 w-full" loading={loading} onClick={() => load(status, cursor)}>Muat lagi</Button>
      )}

      {selected && (
        <RegistrationSheet
          key={selected.id}
          registration={selected}
          onClose={() => setSelected(undefined)}
          onDecided={decided}
          onAccessLost={onAccessLost}
        />
      )}
    </>
  );
}

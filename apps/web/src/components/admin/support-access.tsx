'use client';

import { ORDER_STATUSES, ORDER_STATUS_LABELS, SUPPORT_ACCESS_MAX_HOURS } from '@bakulanku/shared';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { ApiError, api, errorMessage, type ResponseOf } from '@/lib/api';
import { suggestTicket } from '@/lib/admin/billing';

type Access = NonNullable<ResponseOf<'getSupportAccess'>['active']>;
type Orders = ResponseOf<'getAdminStoreOrdersToday'>;

const HOURS = [1, 2, 4, SUPPORT_ACCESS_MAX_HOURS];

function OpenForm({ storeId, onOpened, onAccessLost }: { storeId: string; onOpened: (access: Access) => void; onAccessLost: (error: unknown) => void }) {
  const [ticket, setTicket] = useState(suggestTicket);
  const [reason, setReason] = useState('');
  const [hours, setHours] = useState('2');
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string }>({});
  const [formError, setFormError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFormError(undefined);
    const next = {
      ticket: ticket.trim() ? undefined : 'Isi nomor tiket',
      reason: reason.trim().length >= 5 ? undefined : 'Tulis alasan, minimal 5 huruf',
    };
    setErrors(next);
    if (next.ticket || next.reason) return;
    setSaving(true);
    try {
      onOpened(await api.request('openSupportAccess', {
        params: { targetStoreId: storeId }, body: { ticketNumber: ticket.trim(), reason: reason.trim(), hours: Number(hours) },
      }));
    } catch (error) {
      if (isAccessLost(error)) onAccessLost(error);
      else setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Dengan akses bantuan, Anda bisa melihat jumlah pesanan hari ini milik toko ini. Nomor tiket dan alasan wajib diisi,
        dan pembukaan akses tercatat di catatan audit.
      </p>
      <TextField subtle label="Nomor tiket" value={ticket} error={errors.ticket} disabled={saving} autoComplete="off" maxLength={60}
        onChange={(event) => setTicket(event.target.value)} />
      <TextField subtle label="Alasan" value={reason} error={errors.reason} disabled={saving} autoComplete="off" maxLength={300}
        hint="Contoh: pedagang tidak bisa masuk dan minta dicek." onChange={(event) => setReason(event.target.value)} />
      <SearchDropdown
        label="Lama akses"
        value={hours}
        disabled={saving}
        onChange={(val) => setHours(val)}
        options={HOURS.map((value) => ({ value: String(value), label: `${value} jam` }))}
        searchPlaceholder="Pilih durasi…"
      />
      <FormError message={formError} />
      <Button type="submit" loading={saving}>Buka akses bantuan</Button>
    </form>
  );
}

function OrdersToday({ storeId, onExpired, onAccessLost }: { storeId: string; onExpired: () => void; onAccessLost: (error: unknown) => void }) {
  const [data, setData] = useState<Orders>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    setLoading(true);
    try {
      const next = await api.request('getAdminStoreOrdersToday', { params: { targetStoreId: storeId } });
      if (ticket === latest.current) { setData(next); setError(undefined); }
    } catch (failure) {
      if (ticket !== latest.current) return;
      if (isAccessLost(failure)) onAccessLost(failure);
      else if (failure instanceof ApiError && failure.code === 'akses_support_diperlukan') onExpired();
      else setError(failure);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [storeId, onAccessLost, onExpired]);
  useEffect(() => void load(), [load]);

  if (!data) {
    if (error !== undefined) return <ErrorBlock error={error} onRetry={load} retrying={loading} />;
    return <StatusBlock kind="loading" title="Memuat pesanan hari ini…" />;
  }
  return (
    <section aria-labelledby="orders-today" className="rounded-xl border border-border bg-card p-4 shadow-card">
      <h3 id="orders-today" className="text-lg font-bold">Pesanan hari ini</h3>
      <p className="text-sm text-muted-foreground">
        Menurut zona waktu toko ({data.timezone}), per {formatTime(data.generatedAt)}. Hanya jumlah, tanpa isi pesanan.
      </p>
      <p className="mt-3 text-2xl font-bold tabular-nums">{data.total.toLocaleString('id-ID')} <span className="text-base font-semibold">pesanan</span></p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {ORDER_STATUSES.map((status) => (
          <div key={status}>
            <dt className="text-sm text-muted-foreground">{ORDER_STATUS_LABELS[status]}</dt>
            <dd className="text-xl font-bold tabular-nums">{data.byStatus[status].toLocaleString('id-ID')}</dd>
          </div>
        ))}
      </dl>
      {error !== undefined && <div className="mt-3"><ErrorBlock error={error} onRetry={load} retrying={loading} /></div>}
      <Button variant="outline" className="mt-3" loading={loading} onClick={load}>Muat ulang</Button>
      <p className="mt-2 text-sm text-muted-foreground">Setiap pembacaan tercatat di catatan audit.</p>
    </section>
  );
}

/** Rule 5: an admin sees a store's orders only through a time-boxed, reasoned, audit-logged support access. */
export function SupportAccessPanel({ storeId, onAccessLost }: { storeId: string; onAccessLost: (error: unknown) => void }) {
  const [access, setAccess] = useState<Access | null>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  // Stable on purpose: a new function on every render would read the orders again, and every read is audit-logged.
  const expire = useCallback(() => setAccess(null), []);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    setLoading(true);
    try {
      const state = await api.request('getSupportAccess', { params: { targetStoreId: storeId } });
      if (ticket === latest.current) { setAccess(state.active); setError(undefined); }
    } catch (failure) {
      if (ticket !== latest.current) return;
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(failure);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [storeId, onAccessLost]);
  useEffect(() => void load(), [load]);

  return (
    <section aria-labelledby="support-access" className="mt-6 flex flex-col gap-4">
      <h2 id="support-access" className="text-xl font-extrabold">Akses bantuan</h2>
      {access === undefined && error !== undefined && <ErrorBlock error={error} onRetry={load} retrying={loading} />}
      {access === undefined && error === undefined && <StatusBlock kind="loading" title="Memeriksa akses bantuan…" />}
      {access === null && <OpenForm storeId={storeId} onOpened={setAccess} onAccessLost={onAccessLost} />}
      {access && (
        <>
          <p>
            Akses bantuan aktif sampai <strong>{formatTime(access.expiresAt)}</strong>. Tiket {access.ticketNumber}: {access.reason}
          </p>
          <OrdersToday storeId={storeId} onExpired={expire} onAccessLost={onAccessLost} />
        </>
      )}
    </section>
  );
}

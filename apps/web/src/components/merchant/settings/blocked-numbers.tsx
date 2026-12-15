'use client';

import { Ban, Search, ShieldCheck, ShieldOff, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { formatOrderDateTime } from '@/lib/buyer/order-status';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

interface BlockedNumberItem {
  id: string;
  phone: string;
  reason: string | null;
  createdAt: string;
}

/** Numbers this store takes no orders from. Blocking is for made-up or abusive orders; the store can lift it any time. */
export function BlockedNumbersSection() {
  const { store } = useMerchantStore();
  const params = { storeId: store.storeId };
  const canLift = store.permissions.includes('toko.blokir_nomor');
  const loaded = useLoad((signal) => api.request('listBlockedNumbers', { params, signal }), store.storeId);
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [query, setQuery] = useState('');
  const [confirmTarget, setConfirmTarget] = useState<BlockedNumberItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const items = useMemo(() => loaded.data?.items ?? [], [loaded.data]);
  const filteredItems = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return items;
    return items.filter(
      (item) =>
        item.phone.toLowerCase().includes(keyword) ||
        (item.reason?.toLowerCase().includes(keyword) ?? false),
    );
  }, [items, query]);

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.request('blockNumber', { params, body: { phone, ...(reason.trim() ? { reason: reason.trim() } : {}) } });
      setPhone('');
      setReason('');
      setNotice('Nomor diblokir. Pesanan baru dari nomor ini ditolak.');
      loaded.reload();
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
  }

  async function lift(id: string) {
    setBusy(true);
    setError('');
    try {
      await api.request('unblockNumber', { params: { ...params, blockedId: id } });
      setConfirmTarget(null);
      setNotice('Blokir nomor dibuka. Pembeli dapat memesan kembali.');
      loaded.reload();
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
  }

  return (
    <>
      <section aria-label="Nomor diblokir" className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
        <NoticeBadge message={notice || undefined} onDismiss={() => setNotice('')} />

        <div className="flex items-start justify-between gap-3 border-b pb-3.5">
          <div className="flex items-start gap-3">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <Ban className="size-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-foreground">Daftar nomor diblokir</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Pesanan baru dari nomor di daftar ini otomatis ditolak sistem. Blokir dapat dibuka kapan saja.
              </p>
            </div>
          </div>
          {loaded.data && (
            <Badge tone={items.length > 0 ? 'warning' : 'neutral'} className="shrink-0">
              {items.length} nomor
            </Badge>
          )}
        </div>

        <form onSubmit={add} noValidate className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <PhoneField
                subtle
                label="Nomor WhatsApp"
                value={phone}
                disabled={busy}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (error) setError('');
                }}
              />
            </div>
            <div className="sm:col-span-7">
              <TextField
                subtle
                label="Alasan (opsional)"
                placeholder="Contoh: Pesanan fiktif"
                value={reason}
                maxLength={200}
                disabled={busy}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>
          <FormError message={error || undefined} />
          <Button
            type="submit"
            loading={busy}
            disabled={phone.trim().length < 8}
            className="w-full gap-2 sm:w-auto sm:self-start"
          >
            <Ban aria-hidden className="size-4" />
            Blokir nomor
          </Button>
        </form>

        <div className="flex flex-col gap-3 border-t pt-4">
          {loaded.error ? (
            <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />
          ) : !loaded.data ? (
            <StatusBlock kind="loading" title="Memuat daftar…" />
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed bg-surface/60 px-4 py-6 text-center">
              <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-success-soft text-success-strong">
                <ShieldCheck className="size-5" />
              </span>
              <p className="text-sm font-bold text-foreground">Belum ada nomor yang diblokir</p>
              <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                Semua pembeli saat ini dapat memesan normal. Tambahkan nomor di atas bila ada pesanan fiktif.
              </p>
            </div>
          ) : (
            <>
              {items.length > 5 && (
                <div className="relative">
                  <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Cari nomor atau alasan…"
                    aria-label="Cari nomor diblokir"
                    className="h-11 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Hapus pencarian"
                      className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              )}

              {filteredItems.length === 0 ? (
                <p className="rounded-xl border border-dashed bg-surface/60 p-4 text-center text-sm text-muted-foreground">
                  Tidak ada nomor yang cocok dengan pencarian Anda.
                </p>
              ) : (
                <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border bg-surface/40 px-3.5">
                  {filteredItems.map((item) => (
                    <li key={item.id} className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <p className="font-bold tabular-nums text-foreground">{item.phone}</p>
                          <span className="text-[11px] text-muted-foreground">
                            Diblokir {formatOrderDateTime(item.createdAt)}
                          </span>
                        </div>
                        {item.reason && <p className="mt-0.5 break-words text-xs text-muted-foreground">{item.reason}</p>}
                      </div>
                      {canLift && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setConfirmTarget(item)}
                          className="w-full shrink-0 gap-1.5 px-3.5 text-sm sm:w-auto"
                        >
                          <ShieldOff aria-hidden className="size-3.5" />
                          Buka blokir
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title="Buka blokir nomor ini?"
        description={
          confirmTarget
            ? `Nomor ${confirmTarget.phone} akan dapat memesan kembali di toko Anda.`
            : ''
        }
        confirmLabel="Ya, buka blokir"
        loading={busy}
        onConfirm={() => {
          if (confirmTarget) void lift(confirmTarget.id);
        }}
        onCancel={() => {
          if (!busy) setConfirmTarget(null);
        }}
      />
    </>
  );
}

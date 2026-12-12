'use client';

import { Ban, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

/** Numbers this store takes no orders from. Blocking is for made-up or abusive orders; the store can lift it any time. */
export function BlockedNumbersSection() {
  const { store } = useMerchantStore();
  const params = { storeId: store.storeId };
  const loaded = useLoad((signal) => api.request('listBlockedNumbers', { params, signal }), store.storeId);
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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
      setNotice('Blokir dibuka.');
      loaded.reload();
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
  }

  return (
    <section aria-label="Nomor diblokir" className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <NoticeBadge message={notice || undefined} onDismiss={() => setNotice('')} />
      <div className="flex items-start gap-3 border-b pb-3.5">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
          <Ban className="size-5" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-extrabold text-foreground">Nomor diblokir</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Nomor di daftar ini tidak bisa memesan di toko Anda. Blokir dapat dibuka kapan saja.
          </p>
        </div>
      </div>

      <form onSubmit={add} noValidate className="flex flex-col gap-3">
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
        <TextField
          subtle
          label="Alasan (boleh dikosongkan)"
          placeholder="Contoh: Pesanan fiktif"
          value={reason}
          maxLength={200}
          disabled={busy}
          onChange={(e) => setReason(e.target.value)}
        />
        <FormError message={error || undefined} />
        <Button type="submit" loading={busy} disabled={phone.trim().length < 8} className="w-full sm:w-auto sm:self-start">
          Blokir nomor
        </Button>
      </form>

      <div className="border-t pt-4">
        {loaded.error ? (
          <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />
        ) : !loaded.data ? (
          <StatusBlock kind="loading" title="Memuat daftar…" />
        ) : loaded.data.items.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-surface/60 p-4 text-center text-sm text-muted-foreground">
            Belum ada nomor yang diblokir.
          </p>
        ) : (
          <ul className="divide-y rounded-xl border bg-surface/40 px-3.5">
            {loaded.data.items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold tabular-nums text-foreground">{item.phone}</p>
                  {item.reason && <p className="mt-0.5 break-words text-xs text-muted-foreground">{item.reason}</p>}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={busy}
                  aria-label={`Buka blokir ${item.phone}`}
                  onClick={() => void lift(item.id)}
                  className="shrink-0"
                >
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

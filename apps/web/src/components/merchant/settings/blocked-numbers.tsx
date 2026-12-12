'use client';

import { Ban, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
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
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <NoticeBadge message={notice || undefined} onDismiss={() => setNotice('')} />
      <div className="flex items-start gap-3 border-b pb-3.5">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
          <Ban className="size-5" />
        </span>
        <div>
          <h3 className="text-base font-extrabold">Nomor diblokir</h3>
          <p className="text-xs text-muted-foreground">Nomor di daftar ini tidak bisa memesan di toko Anda.</p>
        </div>
      </div>

      <form onSubmit={add} noValidate className="flex flex-col gap-3">
        <TextField subtle label="Nomor WhatsApp" inputMode="tel" placeholder="0812…" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <TextField subtle label="Alasan (boleh dikosongkan)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
        <Button type="submit" loading={busy} disabled={phone.trim().length < 8}>Blokir nomor</Button>
      </form>
      <FormError message={error || undefined} />

      {loaded.error ? <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />
        : !loaded.data ? <StatusBlock kind="loading" title="Memuat daftar…" />
          : loaded.data.items.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada nomor yang diblokir.</p>
            : (
              <ul className="divide-y">
                {loaded.data.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold tabular-nums">{item.phone}</p>
                      {item.reason && <p className="truncate text-xs text-muted-foreground">{item.reason}</p>}
                    </div>
                    <Button type="button" variant="outline" disabled={busy} aria-label={`Buka blokir ${item.phone}`} onClick={() => void lift(item.id)}>
                      <Trash2 aria-hidden className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
    </div>
  );
}

'use client';

import { formatRupiah, PICKUP_CODE_LENGTH, type apiSchema } from '@bakulanku/shared';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type { z } from 'zod';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ChoiceChips, FieldShell, inputClass } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, isConnectionError } from '@/lib/api';
import { itemsSummary, sortForTab, type Order } from '@/lib/orders/board';
import { canHandOver, cleanPickupCode } from '@/lib/orders/pickup';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';

type Channel = z.input<typeof apiSchema.pickupBody>['paymentChannel'];
const CHANNELS: { value: Channel; label: string }[] = [
  { value: 'tunai', label: 'Tunai' },
  { value: 'qris_di_lapak', label: 'QRIS di lapak' },
];
const BACK = '/pedagang/pesanan';

function PickupForm({ orderId }: { orderId?: string }) {
  const { store } = useMerchantStore();
  const waiting = useLoad((signal) => api.request('listMerchantOrders', {
    params: { storeId: store.storeId }, query: { status: 'siap_diambil', limit: 100 }, signal,
  }), store.storeId);
  const [code, setCode] = useState('');
  const [channel, setChannel] = useState<Channel | ''>('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Order | null>(null);

  const orders = sortForTab('siap', waiting.data?.items ?? []);
  const opened = orders.find((o) => o.id === orderId);
  const ready = code.length === PICKUP_CODE_LENGTH && channel !== '';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || sending) return;
    setSending(true);
    setError('');
    try {
      setResult(await api.request('completePickup', { params: { storeId: store.storeId }, body: { code, paymentChannel: channel } }));
    } catch (failure) {
      // The server answers a repeat with the same order, so a lost answer can simply be sent again.
      setError(`${errorMessage(failure)}${isConnectionError(failure) ? ' Aman dikirim ulang.' : ''}`);
    }
    setSending(false);
  }

  function next() {
    setResult(null);
    setCode('');
    setChannel('');
    waiting.reload();
  }

  if (result) {
    return (
      <div className="flex flex-col gap-3">
        {orderId && result.id !== orderId && (
          <FormError message={`Kode itu milik pesanan ${result.buyerName}, bukan pesanan yang Anda buka. Pastikan barang yang diserahkan benar.`} />
        )}
        <StatusBlock kind="success" title="Pesanan selesai"
          description={`${result.buyerName} · ${formatRupiah(result.finalTotal ?? 0)} · ${itemsSummary(result.items)}`} />
        <Button size="lg" onClick={next}>Kode berikutnya</Button>
        <Button asChild variant="outline"><Link href={BACK}>Kembali ke pesanan</Link></Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {opened && (
        <p className="rounded-lg bg-primary-soft p-3 font-bold text-primary-strong">
          Untuk {opened.buyerName}: terima {formatRupiah(opened.finalTotal ?? 0)}
        </p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-4">
        <FieldShell label="Kode dari HP pembeli" hint="4 angka, ada di pesan WhatsApp pembeli.">
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} type="text" inputMode="numeric" autoComplete="off"
              value={code} onChange={(event) => setCode(cleanPickupCode(event.target.value))}
              className={cn(inputClass, 'min-h-16 text-center text-3xl font-extrabold tracking-[0.4em] tabular-nums')} />
          )}
        </FieldShell>
        <ChoiceChips legend="Dibayar dengan" name="cara-bayar" options={CHANNELS} value={channel} onChange={setChannel} />
        <FormError message={error} />
        <Button type="submit" size="lg" loading={sending} disabled={!ready}>Sudah dibayar, serahkan</Button>
      </form>
      {!!waiting.error && (
        <div className="flex flex-col gap-2">
          <FormError message={`Daftar yang menunggu belum bisa dimuat. ${errorMessage(waiting.error)}`} />
          <Button variant="outline" onClick={waiting.reload} loading={waiting.loading}>Muat daftar lagi</Button>
        </div>
      )}
      {orders.length > 0 && (
        <section aria-labelledby="menunggu" className="flex flex-col gap-2">
          <h2 id="menunggu" className="text-lg font-extrabold">Menunggu diambil</h2>
          <ul className="flex flex-col gap-2">
            {orders.map((order) => (
              <li key={order.id} className="rounded-lg border bg-card p-3">
                <p className="flex items-baseline justify-between gap-2">
                  <strong className="min-w-0 break-words">{order.buyerName}</strong>
                  <span className="shrink-0 font-extrabold">{formatRupiah(order.finalTotal ?? 0)}</span>
                </p>
                <p className="text-sm text-muted-foreground">{itemsSummary(order.items)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function PickupScreen({ orderId }: { orderId?: string }) {
  const { store } = useMerchantStore();
  const allowed = canHandOver(store);
  return (
    <main className="mx-auto max-w-md px-4 pb-24">
      <PageHeader title="Kode ambil" subtitle={store.name} backHref={BACK} />
      {allowed
        ? <PickupForm orderId={orderId} />
        : <StatusBlock kind="empty" title="Anda tidak punya izin" description="Minta pemilik lapak mengizinkan Anda memproses pesanan." />}
    </main>
  );
}

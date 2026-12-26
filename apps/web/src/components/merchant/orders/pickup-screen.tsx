'use client';

import { PICKUP_CODE_LENGTH } from '@bakulanku/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { useWide } from '@/components/admin/use-wide';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, isConnectionError } from '@/lib/api';
import { sortForTab, type Order } from '@/lib/orders/board';
import { canHandOver } from '@/lib/orders/pickup';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { type Channel } from './pickup-shared';
import { PickupResultCard } from './pickup-result-card';
import { PickupOpenedOrder } from './pickup-opened-order';
import { PickupCodeForm } from './pickup-code-form';
import { PickupQueue } from './pickup-queue';

function PickupForm({ orderId }: { orderId?: string }) {
  const { store } = useMerchantStore();
  const wide = useWide();
  const waiting = useLoad((signal) => api.request('listMerchantOrders', {
    params: { storeId: store.storeId }, query: { status: 'siap_diambil', limit: 100 }, signal,
  }), store.storeId);
  const [code, setCode] = useState('');
  const [channel, setChannel] = useState<Channel | ''>('');
  const [selectedId, setSelectedId] = useState<string | undefined>(orderId);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Order | null>(null);
  const [notice, setNotice] = useState('');

  const orders = useMemo(() => sortForTab('siap', waiting.data?.items ?? []), [waiting.data]);
  const filteredOrders = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return orders;
    return orders.filter(
      (o) => o.buyerName.toLowerCase().includes(needle)
        || o.code.toLowerCase().includes(needle)
        || String(o.number).includes(needle),
    );
  }, [orders, search]);
  const opened = orders.find((o) => o.id === selectedId);
  const paidUpFront = opened?.paymentMethod === 'qris';
  const effectiveChannel: Channel | '' = paidUpFront ? 'transfer' : channel;
  const ready = code.length === PICKUP_CODE_LENGTH && effectiveChannel !== '';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || sending) return;
    setSending(true);
    setError('');
    try {
      const done = await api.request('completePickup', { params: { storeId: store.storeId }, body: { code, paymentChannel: effectiveChannel } });
      setResult(done);
      setNotice(`Pesanan ${done.buyerName} selesai diserahkan.`);
    } catch (failure) {
      setError(`${errorMessage(failure)}${isConnectionError(failure) ? ' Aman dikirim ulang.' : ''}`);
    } finally {
      setSending(false);
    }
  }

  function next() {
    setResult(null);
    setCode('');
    setChannel('');
    waiting.reload();
  }

  return (
    <div className="space-y-5">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Code & Payment Form */}
        <section aria-label="Verifikasi kode ambil" className="rounded-2xl border bg-card p-5 shadow-card lg:col-span-5">
          {result ? (
            <PickupResultCard result={result} selectedId={selectedId} onNext={next} />
          ) : (
            <div className="space-y-4">
              <div className="border-b pb-3">
                <h2 className="text-base font-extrabold">Verifikasi Penyerahan</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Masukkan 4 angka dari pesan WhatsApp pembeli.
                </p>
              </div>

              {opened && (
                <PickupOpenedOrder opened={opened} checkedItems={checkedItems} onToggle={(key) => setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }))} />
              )}

              <PickupCodeForm
                code={code}
                onCodeChange={setCode}
                channel={channel}
                onChannelChange={setChannel}
                paidUpFront={paidUpFront}
                error={error}
                sending={sending}
                ready={ready}
                onSubmit={submit}
              />
            </div>
          )}
        </section>

        {/* Right: Waiting Pickup Queue */}
        <PickupQueue
          orders={orders}
          filteredOrders={filteredOrders}
          search={search}
          onSearch={setSearch}
          selectedId={selectedId}
          onSelect={setSelectedId}
          waiting={waiting}
          wide={wide}
        />
      </div>
    </div>
  );
}

export function PickupScreen({ orderId }: { orderId?: string }) {
  const { store } = useMerchantStore();
  const allowed = canHandOver(store);
  return (
    <main className="w-full pb-24 lg:pb-6">
      <PageHeader
        title="Kode ambil"
        subtitle={`Masukkan kode ambil 4 angka dari pembeli dan catat pembayaran di ${store.name}.`}
      />
      {allowed
        ? <PickupForm orderId={orderId} />
        : <StatusBlock kind="empty" title="Anda tidak punya izin" description="Minta pemilik lapak mengizinkan Anda memproses pesanan." />}
    </main>
  );
}

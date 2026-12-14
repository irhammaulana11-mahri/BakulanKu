'use client';

import { formatQuantity, formatRupiah, PICKUP_CODE_LENGTH, type apiSchema } from '@bakulanku/shared';
import { Banknote, Check, CircleCheck, QrCode as QrIcon, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import type { z } from 'zod';
import { useWide } from '@/components/admin/use-wide';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, isConnectionError } from '@/lib/api';
import { itemsSummary, sortForTab, type Order } from '@/lib/orders/board';
import { canHandOver, cleanPickupCode } from '@/lib/orders/pickup';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';

type Channel = z.input<typeof apiSchema.pickupBody>['paymentChannel'];
const CHANNELS: { value: Channel; label: string; icon: typeof Banknote }[] = [
  { value: 'tunai', label: 'Tunai', icon: Banknote },
  { value: 'qris_di_lapak', label: 'QRIS di lapak', icon: QrIcon },
];
const BACK = '/pedagang/pesanan';

function CompactOrderItems({ items }: { items: Order['items'] }) {
  const active = items.filter((item) => item.status === 'tersedia');
  const shown = active.slice(0, 2);
  const rest = active.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((item) => (
        <span
          key={item.id}
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface/70 px-2 py-0.5 text-xs font-medium text-foreground"
        >
          <strong className="font-bold tabular-nums">
            {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)}
          </strong>
          <span className="max-w-36 truncate">{item.productName}</span>
        </span>
      ))}
      {rest > 0 && (
        <span className="rounded-lg bg-chip px-2 py-0.5 text-xs font-bold text-muted-foreground">
          +{rest} lainnya
        </span>
      )}
    </div>
  );
}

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
            <div className="flex flex-col gap-4">
              {selectedId && result.id !== selectedId && (
                <FormError message={`Kode itu milik pesanan ${result.buyerName}, bukan pesanan yang Anda pilih. Pastikan barang yang diserahkan benar.`} />
              )}
              <div className="flex items-start gap-3 rounded-2xl border border-success/25 bg-success-soft/70 p-4">
                <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-strong" />
                <div>
                  <p className="text-sm font-extrabold text-success-strong">
                    Pesanan {result.code} (#{result.number}) selesai &amp; lunas
                  </p>
                  <p className="mt-0.5 text-xs text-foreground/85">
                    Stok berkurang dan penjualan otomatis dicatat ke buku kas.
                  </p>
                </div>
              </div>

              <dl className="divide-y rounded-2xl border bg-surface/50 px-4 text-sm">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-muted-foreground">Pembeli</dt>
                  <dd className="font-bold">{result.buyerName}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-muted-foreground">Barang</dt>
                  <dd className="text-right text-xs text-foreground">{itemsSummary(result.items)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="font-semibold text-foreground">Total lunas</dt>
                  <dd className="text-base font-extrabold tabular-nums text-primary-strong">
                    {formatRupiah(result.finalTotal ?? 0)}
                  </dd>
                </div>
              </dl>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Button asChild variant="ghost" className="border border-border bg-card text-foreground hover:bg-surface">
                  <Link href={BACK}>Kembali ke pesanan</Link>
                </Button>
                <Button onClick={next}>Kode berikutnya</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border-b pb-3">
                <h2 className="text-base font-extrabold">Verifikasi Penyerahan</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Masukkan 4 angka dari pesan WhatsApp pembeli.
                </p>
              </div>

              {opened && (
                <div className="overflow-hidden rounded-xl border border-primary/25 bg-surface/40">
                  <div className="flex items-center justify-between gap-2 border-b border-primary/15 bg-primary-soft/60 px-4 py-2.5">
                    <span className="text-sm font-extrabold text-primary-strong">
                      {opened.buyerName} · {opened.code}
                    </span>
                    <span className="text-sm font-extrabold tabular-nums text-foreground">
                      {formatRupiah(opened.finalTotal ?? 0)}
                    </span>
                  </div>
                  <ul className="divide-y">
                    {opened.items
                      .filter((item) => item.status === 'tersedia')
                      .map((item) => {
                        const key = `${opened.id}:${item.id}`;
                        const checked = Boolean(checkedItems[key]);
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              aria-pressed={checked}
                              onClick={() => setCheckedItems((prev) => ({ ...prev, [key]: !checked }))}
                              className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface"
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <span
                                  aria-hidden
                                  className={cn(
                                    'flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                                    checked
                                      ? 'border-success bg-success text-success-foreground'
                                      : 'border-border bg-card text-transparent',
                                  )}
                                >
                                  <Check className="size-3.5" strokeWidth={2.6} />
                                </span>
                                <span className={cn('min-w-0 truncate text-xs font-semibold', checked && 'text-muted-foreground line-through')}>
                                  <strong className="mr-1.5 font-extrabold tabular-nums text-foreground">
                                    {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)}
                                  </strong>
                                  {item.productName}
                                </span>
                              </span>
                              <span className="shrink-0 text-xs font-bold tabular-nums text-muted-foreground">
                                {formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                  </ul>
                </div>
              )}

              <form onSubmit={submit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="pickup-code-input" className="text-sm font-bold text-foreground">
                    Kode ambil (4 angka)
                  </label>
                  <input
                    id="pickup-code-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    autoFocus
                    maxLength={PICKUP_CODE_LENGTH}
                    placeholder="••••"
                    value={code}
                    onChange={(event) => setCode(cleanPickupCode(event.target.value))}
                    className="min-h-16 w-full rounded-xl border border-border bg-surface/70 px-4 text-center text-3xl font-extrabold tracking-[0.5em] tabular-nums text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                </div>

                {paidUpFront ? (
                  <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success-soft/60 px-4 py-3">
                    <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-strong" />
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-success-strong">Sudah lunas di muka (Transfer / QRIS)</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-foreground/85">
                        Pembayaran sudah diverifikasi sebelumnya. Cukup cocokkan barang dan masukkan kode ambil.
                      </p>
                    </div>
                  </div>
                ) : (
                  <fieldset className="flex flex-col gap-2">
                    <legend className="text-sm font-bold text-foreground">Metode pembayaran</legend>
                    <div className="grid grid-cols-2 gap-2.5">
                      {CHANNELS.map(({ value, label, icon: Icon }) => {
                        const selected = channel === value;
                        return (
                          <label
                            key={value}
                            className={cn(
                              'relative flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors',
                              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                              selected
                                ? 'border-primary bg-primary-soft/80 font-bold text-primary-strong shadow-xs'
                                : 'border-border bg-surface/60 font-semibold text-foreground hover:bg-card',
                            )}
                          >
                            <Icon aria-hidden className="size-4 shrink-0" />
                            <span>{label}</span>
                            <input
                              type="radio"
                              name="cara-bayar"
                              value={value}
                              checked={selected}
                              onChange={() => setChannel(value)}
                              className="absolute inset-0 cursor-pointer appearance-none rounded-xl opacity-0"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                <FormError message={error} />

                <Button type="submit" size="lg" loading={sending} disabled={!ready}>
                  {paidUpFront ? 'Serahkan barang' : 'Sudah dibayar, serahkan'}
                </Button>
              </form>
            </div>
          )}
        </section>

        {/* Right: Waiting Pickup Queue */}
        <section aria-labelledby="menunggu" className="overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-7">
          <div className="space-y-3 border-b bg-card px-5 py-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="menunggu" className="text-base font-extrabold">Antrean Siap Diambil</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Pilih baris untuk memeriksa rincian barang dan total tagihan.
                </p>
              </div>
              <Badge tone={orders.length > 0 ? 'warning' : 'neutral'}>{orders.length}</Badge>
            </div>

            {orders.length > 0 && (
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  aria-label="Cari pembeli di antrean"
                  placeholder="Cari nama pembeli atau nomor pesanan…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-border bg-surface/50 pr-3.5 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                />
              </div>
            )}
          </div>

          {waiting.error ? (
            <div className="space-y-3 p-4">
              <FormError message={`Daftar yang menunggu belum bisa dimuat. ${errorMessage(waiting.error)}`} />
              <Button
                variant="ghost"
                onClick={waiting.reload}
                loading={waiting.loading}
                className="border border-border bg-card text-foreground hover:bg-surface"
              >
                Muat daftar lagi
              </Button>
            </div>
          ) : waiting.loading && !waiting.data ? (
            <div className="p-4">
              <StatusBlock kind="loading" title="Memuat antrean…" />
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-5">
              <StatusBlock
                kind="empty"
                title={orders.length === 0 ? 'Belum ada pesanan siap diambil' : 'Pembeli tidak ditemukan'}
                description={orders.length === 0 ? 'Pesanan yang sudah disiapkan akan muncul di sini.' : 'Coba kata kunci pencarian lain.'}
              />
            </div>
          ) : wide ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <caption className="sr-only">Daftar pesanan siap diambil</caption>
                <thead className="border-b bg-surface">
                  <tr>
                    <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Pembeli</th>
                    <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Barang</th>
                    <th scope="col" className="px-5 py-3 text-right text-xs font-bold text-muted-foreground">Tagihan</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredOrders.map((order) => (
                    <tr
                      key={order.id}
                      onClick={() => setSelectedId(order.id)}
                      className={cn(
                        'cursor-pointer transition-colors hover:bg-surface/80',
                        order.id === selectedId && 'bg-primary-soft/45',
                      )}
                    >
                      <td className="px-5 py-3">
                        <p className="font-bold text-foreground">{order.buyerName}</p>
                        <p className="text-xs text-muted-foreground">{order.code} · #{order.number}</p>
                      </td>
                      <td className="px-5 py-3"><CompactOrderItems items={order.items} /></td>
                      <td className="px-5 py-3 text-right text-sm font-extrabold tabular-nums whitespace-nowrap">
                        {formatRupiah(order.finalTotal ?? 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="divide-y">
              {filteredOrders.map((order) => (
                <li key={order.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(order.id)}
                    className={cn(
                      'w-full cursor-pointer p-4 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring',
                      order.id === selectedId && 'bg-primary-soft/45',
                    )}
                  >
                    <p className="flex items-baseline justify-between gap-2">
                      <strong className="min-w-0 break-words">{order.buyerName} · {order.code}</strong>
                      <span className="shrink-0 font-extrabold tabular-nums">{formatRupiah(order.finalTotal ?? 0)}</span>
                    </p>
                    <div className="mt-1.5">
                      <CompactOrderItems items={order.items} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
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

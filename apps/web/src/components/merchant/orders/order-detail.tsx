'use client';

import { canTransition, formatQuantity, formatRupiah } from '@bakulanku/shared';
import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, ApiError, errorMessage } from '@/lib/api';
import { isStep, runAction } from '@/lib/orders/actions';
import { nextAction, orderChip, sourceLabel, type Order, type OrderLine } from '@/lib/orders/board';
import { pickupHref } from '@/lib/orders/pickup';
import { fetchAllProducts } from '@/lib/products/fetch';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { CancelSheet } from './cancel-sheet';
import { ConfirmForm } from './confirm-form';

const BACK = '/pedagang/pesanan';
const ANSWERS = { menunggu: 'Menunggu jawaban pembeli', disetujui: 'Pembeli setuju', ditolak: 'Pembeli menolak' } as const;

function pickupText(order: Order) {
  if (!order.pickupAt) return 'ambil secepatnya';
  return `ambil ${new Date(order.pickupAt).toLocaleString('id-ID', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;
}

function Lines({ order, onWithdraw, sending }: {
  order: Order;
  onWithdraw: ((line: OrderLine) => void) | null;
  sending: boolean;
}) {
  return (
    <ul className="divide-y">
      {order.items.map((line) => {
        const replaced = order.items.find((i) => i.id === line.replacesItemId);
        const sold = line.status === 'tersedia';
        return (
          <li key={line.id} className="flex flex-col gap-1.5 px-5 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 font-bold text-foreground break-words">{line.productName}</span>
              <span className="shrink-0 font-extrabold tabular-nums">
                {sold ? formatRupiah(line.finalSubtotal ?? line.estimatedSubtotal) : formatRupiah(0)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatQuantity((sold && line.finalQuantity) || line.requestedQuantity, line.unit)}
              {' · '}{formatRupiah(line.unitPrice)} / {line.unit}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {line.status === 'habis' && !replaced && <Badge tone="warning">Habis</Badge>}
              {line.status === 'diganti' && <Badge tone="warning">Diganti</Badge>}
              {replaced && line.approval && (
                <span className="text-xs font-medium text-muted-foreground">
                  Pengganti {replaced.productName} · {ANSWERS[line.approval]}
                </span>
              )}
            </div>
            {line.approval === 'menunggu' && onWithdraw && (
              <div className="pt-1">
                <Button
                  variant="ghost"
                  loading={sending}
                  onClick={() => onWithdraw(line)}
                  className="border border-border bg-card text-xs text-foreground hover:bg-surface"
                >
                  Tarik tawaran
                </Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function OrderDetail({ orderId }: { orderId: string }) {
  const { store } = useMerchantStore();
  const params = { storeId: store.storeId, orderId };
  const loaded = useLoad((signal) => api.request('getMerchantOrder', { params, signal }), orderId);
  const order = loaded.data;
  const canConfirm = store.permissions.includes('pesanan.konfirmasi_harga');
  /** The merchant chose to change a packaged order that could be accepted as it is. */
  const [adjusting, setAdjusting] = useState(false);
  const confirming = !!order && order.status === 'baru' && canConfirm && (!order.canAcceptDirectly || adjusting);
  const products = useLoad((signal) => fetchAllProducts(store.storeId, signal), confirming ? store.storeId : null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelling, setCancelling] = useState(false);

  async function send(work: () => Promise<Order>, done: (result: Order) => string) {
    setSending(true);
    setError('');
    setNotice('');
    try {
      const result = await work();
      loaded.setData(result);
      setAdjusting(false);
      setCancelling(false);
      setNotice(done(result));
    } catch (failure) {
      setError(errorMessage(failure));
      setCancelling(false);
      // Someone else moved the order, or stock changed: show how it stands now.
      if (failure instanceof ApiError && failure.status === 409) loaded.reload();
    }
    setSending(false);
  }

  if (!order) {
    return (
      <main className="w-full pb-24 lg:pb-4">
        <PageHeader title="Pesanan" backHref={BACK} />
        {loaded.error
          ? <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />
          : <StatusBlock kind="loading" title="Memuat pesanan…" />}
      </main>
    );
  }

  const chip = orderChip(order);
  const action = nextAction(order, store.permissions);
  const step = action && isStep(action.kind) ? { kind: action.kind, label: action.label } : null;
  const canCancel = store.permissions.includes('pesanan.batalkan') && canTransition(order.status, 'dibatalkan', 'pedagang');
  const outcome = (result: Order) => {
    if (result.status === 'dibatalkan') return 'Pesanan dibatalkan. Pembeli sudah dikabari.';
    if (result.status === 'konfirmasi_harga') return 'Tawaran pengganti dikirim. Tunggu jawaban pembeli.';
    return 'Total sudah dikirim ke pembeli.';
  };
  const withdrawn = (result: Order) => {
    if (result.status === 'konfirmasi_harga') return 'Tawaran ditarik. Masih menunggu jawaban pembeli untuk yang lain.';
    if (result.status === 'dibatalkan') return outcome(result);
    return 'Tawaran ditarik. Total sudah dikirim ke pembeli.';
  };

  return (
    <main className="w-full pb-24 lg:pb-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PageHeader
        title={order.buyerName}
        backHref={BACK}
        subtitle={`Pesanan #${order.number} · via ${sourceLabel(order.source)} · ${pickupText(order)}`}
        // A sale at the stall has no buyer number ('-'): there is nobody to chat with.
        action={order.source === 'kasir' ? undefined : (
          <Button
            asChild
            variant="ghost"
            className="gap-2 border border-border bg-card text-foreground hover:bg-surface whitespace-nowrap"
          >
            <a href={`https://wa.me/${order.buyerPhone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden className="size-4 text-primary-strong" />
              Chat WhatsApp
            </a>
          </Button>
        )}
      />

      <div className="space-y-4">
        <FormError message={error} />

        {confirming ? (
          <div className="space-y-4">
            <div className="rounded-2xl border bg-card p-5 shadow-card">
              {products.data
                ? <ConfirmForm key={order.id} order={order} products={products.data} sending={sending}
                    onSend={(body) => send(() => api.request('confirmPrice', { params, body }), outcome)} />
                : products.error
                  ? <ErrorBlock error={products.error} onRetry={products.reload} retrying={products.loading} />
                  : <StatusBlock kind="loading" title="Memuat harga hari ini…" />}
            </div>
            {canCancel && (
              <div className="flex justify-end">
                <Button
                  variant="ghost"
                  onClick={() => setCancelling(true)}
                  className="border border-border bg-card text-destructive hover:bg-surface"
                >
                  Batalkan pesanan
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Left: Order Items */}
            <section aria-label="Daftar barang pesanan" className="overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-7">
              <div className="flex items-center justify-between gap-2 border-b bg-card px-5 py-4">
                <h2 className="text-base font-extrabold">Rincian Barang ({order.items.length})</h2>
                <Badge tone={chip.tone}>{chip.label}</Badge>
              </div>
              <Lines
                order={order}
                sending={sending}
                onWithdraw={canConfirm && order.status === 'konfirmasi_harga'
                  ? (line) => send(() => api.request('withdrawSubstitute', { params: { ...params, itemId: line.id } }), withdrawn)
                  : null}
              />
            </section>

            {/* Right: Summary & Actions */}
            <aside aria-label="Ringkasan dan tindakan pesanan" className="space-y-4 lg:col-span-5">
              <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
                <h2 className="border-b pb-3 text-base font-extrabold">Ringkasan Pesanan</h2>

                <dl className="divide-y text-sm">
                  <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd><Badge tone={chip.tone}>{chip.label}</Badge></dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-muted-foreground">Jadwal ambil</dt>
                    <dd className="font-semibold capitalize">{pickupText(order)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                    <dt className="font-semibold text-foreground">{order.finalTotal === null ? 'Perkiraan total' : 'Total'}</dt>
                    <dd className="text-xl font-extrabold tabular-nums text-primary-strong">
                      {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
                    </dd>
                  </div>
                </dl>

                {order.note && (
                  <div className="rounded-xl bg-surface/70 p-3 text-xs leading-relaxed text-foreground">
                    <span className="font-bold text-muted-foreground">Catatan pembeli: </span>
                    “{order.note}”
                  </div>
                )}

                {order.status === 'siap_diambil' && (
                  <p className="rounded-xl bg-primary-soft/70 px-3.5 py-2.5 text-xs font-semibold text-primary-strong">
                    Minta kode ambil 4 angka dari pembeli saat barang diambil.
                  </p>
                )}

                <div className="flex flex-col gap-2.5 border-t pt-3">
                  {action?.kind === 'serahkan' && (
                    <Button asChild size="lg" className="w-full"><Link href={pickupHref(order.id)}>{action.label}</Link></Button>
                  )}
                  {step && (
                    <Button
                      size="lg"
                      className="w-full"
                      loading={sending}
                      onClick={() => send(() => runAction(store.storeId, order, step.kind), () => '')}
                    >
                      {step.label}
                    </Button>
                  )}
                  {order.status === 'baru' && order.canAcceptDirectly && canConfirm && (
                    <Button
                      variant="ghost"
                      onClick={() => setAdjusting(true)}
                      className="w-full border border-border bg-card text-foreground hover:bg-surface"
                    >
                      Ada barang habis? Ubah dulu
                    </Button>
                  )}
                  {canCancel && (
                    <Button
                      variant="ghost"
                      onClick={() => setCancelling(true)}
                      className="w-full text-destructive hover:bg-surface"
                    >
                      Batalkan pesanan
                    </Button>
                  )}
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>

      <CancelSheet open={cancelling} buyerName={order.buyerName} sending={sending} onClose={() => setCancelling(false)}
        onCancel={(reason) => send(() => api.request('cancelMerchantOrder', { params, body: { reason } }),
          () => 'Pesanan dibatalkan. Pembeli sudah dikabari.')} />
    </main>
  );
}

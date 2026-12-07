'use client';

import { canTransition, formatQuantity, formatRupiah } from '@bakulanku/shared';
import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
    <ul className="flex flex-col gap-2">
      {order.items.map((line) => {
        const replaced = order.items.find((i) => i.id === line.replacesItemId);
        const sold = line.status === 'tersedia';
        return (
          <li key={line.id} className="flex flex-col gap-1 rounded-lg border bg-card p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 font-bold break-words">{line.productName}</span>
              <span className="shrink-0 font-extrabold">
                {sold ? formatRupiah(line.finalSubtotal ?? line.estimatedSubtotal) : formatRupiah(0)}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {formatQuantity((sold && line.finalQuantity) || line.requestedQuantity, line.unit)}
              {' · '}{formatRupiah(line.unitPrice)} / {line.unit}
            </p>
            {line.status === 'habis' && !replaced && <Badge className="self-start" tone="warning">Habis</Badge>}
            {line.status === 'diganti' && <Badge className="self-start" tone="warning">Diganti</Badge>}
            {replaced && line.approval && <p className="text-sm">Pengganti {replaced.productName} · {ANSWERS[line.approval]}</p>}
            {line.approval === 'menunggu' && onWithdraw && (
              <Button variant="outline" loading={sending} onClick={() => onWithdraw(line)}>Tarik tawaran</Button>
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
      <main className="mx-auto max-w-md px-4 pb-24">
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
    <main className="mx-auto max-w-md px-4 pb-24">
      <PageHeader title={order.buyerName} backHref={BACK}
        subtitle={`#${order.number} · via ${sourceLabel(order.source)} · ${pickupText(order)}`} />
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Badge tone={chip.tone}>{chip.label}</Badge>
          <Button asChild variant="ghost" className="shrink-0 px-2 whitespace-nowrap">
            <a href={`https://wa.me/${order.buyerPhone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden />Chat WhatsApp
            </a>
          </Button>
        </div>
        {order.note && (
          <p className="rounded-lg border border-dashed border-muted-foreground bg-muted p-3 text-sm break-words">Catatan pembeli: “{order.note}”</p>
        )}
        {notice && <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">{notice}</p>}
        <FormError message={error} />

        {confirming ? (
          products.data
            ? <ConfirmForm key={order.id} order={order} products={products.data} sending={sending}
                onSend={(body) => send(() => api.request('confirmPrice', { params, body }), outcome)} />
            : products.error
              ? <ErrorBlock error={products.error} onRetry={products.reload} retrying={products.loading} />
              : <StatusBlock kind="loading" title="Memuat harga hari ini…" />
        ) : (
          <>
            <Lines order={order} sending={sending}
              onWithdraw={canConfirm && order.status === 'konfirmasi_harga'
                ? (line) => send(() => api.request('withdrawSubstitute', { params: { ...params, itemId: line.id } }), withdrawn)
                : null} />
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-muted-foreground">{order.finalTotal === null ? 'Perkiraan total' : 'Total'}</span>
              <span className="text-2xl font-extrabold">{formatRupiah(order.finalTotal ?? order.estimatedTotal)}</span>
            </p>
            {order.status === 'siap_diambil' && (
              <p className="rounded-lg bg-muted p-3">Minta kode ambil 4 angka dari pembeli saat barang diambil.</p>
            )}
            {action?.kind === 'serahkan' && (
              <Button asChild size="lg"><Link href={pickupHref(order.id)}>{action.label}</Link></Button>
            )}
            {step && (
              <Button size="lg" loading={sending}
                onClick={() => send(() => runAction(store.storeId, order, step.kind), () => '')}>
                {step.label}
              </Button>
            )}
            {order.status === 'baru' && order.canAcceptDirectly && canConfirm && (
              <Button variant="outline" onClick={() => setAdjusting(true)}>Ada barang habis? Ubah dulu</Button>
            )}
          </>
        )}
        {canCancel && <Button variant="ghost" onClick={() => setCancelling(true)}>Batalkan pesanan</Button>}
      </div>
      <CancelSheet open={cancelling} buyerName={order.buyerName} sending={sending} onClose={() => setCancelling(false)}
        onCancel={(reason) => send(() => api.request('cancelMerchantOrder', { params, body: { reason } }),
          () => 'Pesanan dibatalkan. Pembeli sudah dikabari.')} />
    </main>
  );
}

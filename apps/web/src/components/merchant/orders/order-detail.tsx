'use client';

import { canTransition, formatQuantity, formatRupiah, ORDER_STATUS_LABELS } from '@bakulanku/shared';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Printer,
  RefreshCw,
  ShoppingBag,
  Store,
  User,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api, ApiError, errorMessage } from '@/lib/api';
import {
  buildReceiptWhatsAppText,
  buildWhatsAppReceiptUrl,
  loadPrinterSettings,
  type ReceiptStoreMeta,
} from '@/lib/merchant/printer';
import { isStep, runAction } from '@/lib/orders/actions';
import { deliveryMapUrl, nextAction, orderChip, sourceLabel, type Order, type OrderLine } from '@/lib/orders/board';
import { pickupHref } from '@/lib/orders/pickup';
import { fetchAllProducts } from '@/lib/products/fetch';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore, useSay } from '../merchant-store';
import { PageHeader } from '../page-header';
import { PrinterStatusBar, ReceiptPrintActions, ThermalReceiptCard } from '../thermal-receipt';
import { BlockNumberButton } from './block-number-button';
import { PaymentProofPanel } from './payment-proof-panel';
import { CancelSheet } from './cancel-sheet';
import { ConfirmForm } from './confirm-form';

const BACK = '/pedagang/pesanan';
const ANSWERS = { menunggu: 'Menunggu jawaban pembeli', disetujui: 'Pembeli setuju', ditolak: 'Pembeli menolak' } as const;
const PAYMENT_LABELS: Record<Order['paymentMethod'], string> = {
  bayar_saat_ambil: 'Bayar saat ambil',
  qris: 'QRIS',
};
const historyTime = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function stepContext(order: Order, status: Order['status'], say: (text: string) => string): string | null {
  if (status === 'baru') {
    return say(`Masuk via ${sourceLabel(order.source)} · ${order.items.length} barang · Perkiraan ${formatRupiah(order.estimatedTotal)}`);
  }
  if (status === 'konfirmasi_harga') {
    return say('Menunggu persetujuan perubahan atau pengganti barang dari pembeli.');
  }
  if (status === 'bayar_saat_ambil' || status === 'menunggu_bayar') {
    const total = order.finalTotal ?? order.estimatedTotal;
    return `${PAYMENT_LABELS[order.paymentMethod]} · Total ${formatRupiah(total)}`;
  }
  if (status === 'disiapkan') {
    return `Jadwal ambil: ${pickupText(order)}`;
  }
  if (status === 'siap_diambil') {
    return order.delivery.method === 'kirim'
      ? 'Pesanan siap diantar ke alamat pembeli.'
      : 'Pesanan siap diserahkan kepada pembeli di lapak.';
  }
  if (status === 'selesai') {
    return `Transaksi selesai · Total ${formatRupiah(order.finalTotal ?? order.estimatedTotal)}`;
  }
  if (status === 'dibatalkan') {
    return 'Pesanan dibatalkan dan stok dikembalikan.';
  }
  return null;
}

function OrderProgressStepper({ order }: { order: Order }) {
  const say = useSay();
  if (order.status === 'dibatalkan') {
    const cancelDetail = stepContext(order, 'dibatalkan', say);
    return (
      <section aria-label="Status pesanan dibatalkan" className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-surface px-5 py-4 shadow-card">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-destructive">
          <XCircle className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-foreground">Pesanan dibatalkan</p>
          {cancelDetail && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{cancelDetail}</p>}
        </div>
      </section>
    );
  }

  const stageIndex = (() => {
    if (order.status === 'selesai') return 3;
    if (order.status === 'siap_diambil') return 2;
    if (order.status === 'disiapkan' || order.status === 'bayar_saat_ambil' || order.status === 'menunggu_bayar') return 1;
    return 0;
  })();

  const isDelivery = order.delivery.method === 'kirim';
  const stages = [
    { label: 'Pesanan Masuk', icon: ShoppingBag },
    { label: 'Disiapkan', icon: Package },
    { label: isDelivery ? 'Siap Dikirim' : 'Siap Diambil', icon: Store },
    { label: 'Selesai', icon: CheckCircle2 },
  ];

  return (
    <section aria-label="Progres pesanan" className="rounded-2xl border bg-card px-5 py-4 shadow-card">
      <div className="relative">
        <div aria-hidden className="absolute top-[17px] right-10 left-10 hidden h-0.5 bg-border sm:block">
          <div
            className="h-full bg-success transition-[width] duration-300"
            style={{ width: `${(stageIndex / 3) * 100}%` }}
          />
        </div>
        <ol className="relative grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {stages.map((stage, idx) => {
            const done = idx < stageIndex || (idx === 3 && stageIndex === 3);
            const current = idx === stageIndex && stageIndex < 3;
            const Icon = stage.icon;
            return (
              <li key={stage.label} className="flex items-center gap-3 sm:flex-col sm:items-center sm:gap-1.5 sm:text-center">
                <span
                  aria-hidden
                  className={
                    done
                      ? 'flex size-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong ring-4 ring-card'
                      : current
                        ? 'flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground ring-4 ring-card'
                        : 'flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground ring-4 ring-card'
                  }
                >
                  {done ? <Check className="size-4" /> : <Icon className="size-4" />}
                </span>
                <div className="min-w-0">
                  <p className={done || current ? 'truncate text-xs font-extrabold text-foreground' : 'truncate text-xs font-semibold text-muted-foreground'}>
                    {stage.label}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {done ? 'Selesai' : current ? 'Tahap saat ini' : 'Menunggu'}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function StepIcon({ status }: { status: Order['status'] }) {
  if (status === 'dibatalkan') return <XCircle className="size-4" />;
  if (status === 'selesai') return <CheckCircle2 className="size-4" />;
  if (status === 'siap_diambil') return <Store className="size-4" />;
  if (status === 'disiapkan' || status === 'bayar_saat_ambil' || status === 'menunggu_bayar') return <Package className="size-4" />;
  return <ShoppingBag className="size-4" />;
}

function OrderHistoryCard({ order }: { order: Order }) {
  const say = useSay();
  const steps = order.history.length > 0
    ? [...order.history].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
    : [{ status: order.status, at: order.createdAt }];

  return (
    <section aria-labelledby="histori-pesanan" className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="mb-4 flex items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <Clock aria-hidden className="size-4 text-primary-strong" />
          <h2 id="histori-pesanan" className="text-base font-extrabold">Histori Pesanan</h2>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">{steps.length} tahap</span>
      </div>

      <ol className="space-y-4">
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const isCancelled = step.status === 'dibatalkan';
          const isDone = step.status === 'selesai';
          const detail = stepContext(order, step.status, say);

          return (
            <li key={`${step.status}-${step.at}-${idx}`} className="relative flex gap-3.5">
              {!isLast && (
                <span
                  aria-hidden
                  className="absolute top-8 bottom-[-18px] left-[15px] w-0.5 bg-border"
                />
              )}
              <span
                aria-hidden
                className={
                  isCancelled
                    ? 'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-strong'
                    : isDone || isLast
                      ? 'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong'
                      : 'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground'
                }
              >
                <StepIcon status={step.status} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-foreground">
                    {order.delivery.method === 'kirim' && step.status === 'siap_diambil'
                      ? 'Siap dikirim'
                      : ORDER_STATUS_LABELS[step.status]}
                  </p>
                  <time dateTime={step.at} className="text-xs tabular-nums text-muted-foreground">
                    {historyTime.format(new Date(step.at))}
                  </time>
                </div>
                {detail ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{detail}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function pickupText(order: Order) {
  const verb = order.delivery.method === 'kirim' ? 'kirim' : 'ambil';
  if (!order.pickupAt) return `${verb} secepatnya`;
  return `${verb} ${new Date(order.pickupAt).toLocaleString('id-ID', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;
}

function Lines({ order, onWithdraw, sending }: {
  order: Order;
  onWithdraw: ((line: OrderLine) => void) | null;
  sending: boolean;
}) {
  return (
    <>
      <ul className="divide-y">
        {order.items.map((line) => {
          const replaced = order.items.find((i) => i.id === line.replacesItemId);
          const sold = line.status === 'tersedia';
          const initial = line.productName.trim().slice(0, 1).toUpperCase() || '?';
          return (
            <li key={line.id} className="flex items-start gap-3.5 px-5 py-4">
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-surface text-sm font-extrabold text-primary-strong"
              >
                {initial}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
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
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t bg-surface/60 px-5 py-4">
        <span className="text-sm font-bold text-muted-foreground">
          {order.status === 'dibatalkan' ? 'Total pesanan (dibatalkan)' : order.finalTotal === null ? 'Perkiraan total' : 'Total bayar'}
        </span>
        <span className="text-xl font-extrabold tabular-nums text-primary-strong">
          {formatRupiah(order.status === 'dibatalkan' ? order.estimatedTotal : order.finalTotal ?? order.estimatedTotal)}
        </span>
      </div>
    </>
  );
}

export function OrderDetail({ orderId }: { orderId: string }) {
  const say = useSay();
  const { store } = useMerchantStore();
  const params = { storeId: store.storeId, orderId };
  const loaded = useLoad((signal) => api.request('getMerchantOrder', { params, signal }), orderId);
  const storeProfile = useLoad((signal) => api.request('getStore', { params: { slug: store.slug }, signal }), store.slug);
  const storeMeta: ReceiptStoreMeta = {
    slug: store.slug,
    marketName: storeProfile.data?.marketName,
    stall: storeProfile.data?.stall,
  };
  const order = loaded.data;
  const canConfirm = store.permissions.includes('pesanan.konfirmasi_harga');
  /** The merchant chose to change a packaged order that could be accepted as it is. */
  const [adjusting, setAdjusting] = useState(false);
  // Not before the buyer has confirmed the number: the server refuses it, and the notice explains why.
  const confirming = !!order && order.status === 'baru' && order.phoneConfirmed && canConfirm && (!order.canAcceptDirectly || adjusting);
  const products = useLoad((signal) => fetchAllProducts(store.storeId, signal), confirming ? store.storeId : null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [printError, setPrintError] = useState('');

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

  const isDelivery = order.delivery.method === 'kirim';
  const chip = orderChip(order);
  const action = nextAction(order, store.permissions);
  const step = action && isStep(action.kind) ? { kind: action.kind, label: action.label } : null;
  const canCancel = store.permissions.includes('pesanan.batalkan') && canTransition(order.status, 'dibatalkan', 'pedagang');
  const isRunning = order.status !== 'selesai' && order.status !== 'dibatalkan';
  const waitingBuyerConfirm = !order.phoneConfirmed && order.status === 'baru';
  const canBlockNumber = store.permissions.includes('toko.blokir_nomor')
    && isRunning
    && Boolean(order.buyerPhone && order.buyerPhone !== '-');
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
    <main className="w-full pb-40 lg:pb-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PageHeader
        title={order.buyerName}
        titleExtra={order.buyerPhone && order.buyerPhone !== '-' ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-bold tabular-nums text-foreground sm:text-sm">
            <Phone aria-hidden className="size-3.5 text-primary-strong" />
            {order.buyerPhone}
          </span>
        ) : undefined}
        backHref={BACK}
        subtitle={(
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span className="inline-flex items-center rounded-xl border border-primary/20 bg-primary-soft px-3 py-1 text-base font-extrabold tracking-wider tabular-nums text-primary-strong sm:text-lg">
              {order.code}
            </span>
            <span className="text-xs text-muted-foreground sm:text-sm">
              Pesanan #{order.number} · via {sourceLabel(order.source)} · {pickupText(order)}
            </span>
          </div>
        )}
        action={(
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              loading={loaded.loading}
              aria-label="Segarkan pesanan"
              title="Segarkan"
              onClick={() => loaded.reload()}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              {!loaded.loading && <RefreshCw aria-hidden className="size-4 text-primary-strong" />}
            </Button>
            {order.source !== 'kasir' && (
              <Button
                asChild
                variant="ghost"
                className="gap-2 border border-border bg-card px-3.5 text-foreground hover:bg-surface whitespace-nowrap"
              >
                <a
                  href={`https://wa.me/${order.buyerPhone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Chat WhatsApp pembeli"
                >
                  <MessageCircle aria-hidden className="size-4 text-success-strong" />
                  <span>Chat WhatsApp</span>
                </a>
              </Button>
            )}
          </div>
        )}
      />

      <div className="space-y-4">
        <FormError message={error} />

        {confirming ? (
          products.data ? (
            <ConfirmForm
              key={order.id}
              order={order}
              products={products.data}
              sending={sending}
              onCancel={canCancel ? () => setCancelling(true) : undefined}
              onSend={(body) => send(() => api.request('confirmPrice', { params, body }), outcome)}
            />
          ) : products.error ? (
            <ErrorBlock error={products.error} onRetry={products.reload} retrying={products.loading} />
          ) : (
            <StatusBlock kind="loading" title="Memuat harga hari ini…" />
          )
        ) : (
          <div className="space-y-5">
            <OrderProgressStepper order={order} />

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              {/* Left: Order Items & History */}
              <div className="space-y-5 lg:col-span-7">
                <section aria-label={say("Daftar barang pesanan")} className="overflow-hidden rounded-2xl border bg-card shadow-card">
                  <div className="flex items-center justify-between gap-2 border-b bg-card px-5 py-4">
                    <h2 className="text-base font-extrabold">{say('Rincian Barang')} ({order.items.length})</h2>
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

                <OrderHistoryCard order={order} />
              </div>

              {/* Right: Buyer & Payment Summary Cards */}
              <aside aria-label="Ringkasan dan tindakan pesanan" className="space-y-4 lg:sticky lg:top-6 lg:col-span-5">
                {order.messageStatus === 'gagal' && store.permissions.includes('pesanan.proses') && (
                  <section aria-label="Pesan belum terkirim" className="space-y-3.5 rounded-2xl border border-destructive/40 bg-surface p-5 shadow-card">
                    <div className="flex items-start gap-3">
                      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-destructive">
                        <MessageCircle className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-foreground">Pesan belum sampai ke pembeli</h2>
                        <p className="mt-1 text-sm leading-relaxed text-foreground/85">
                          WhatsApp sempat terputus, jadi pesan terakhir untuk pembeli belum terkirim. Kirim ulang, atau hubungi pembeli langsung.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button" variant="outline" loading={sending} className="w-full gap-2"
                      onClick={() => void send(() => api.request('resendOrderMessage', { params }), () => 'Pesan dikirim ulang ke pembeli.')}
                    >
                      <RefreshCw aria-hidden className="size-4" />
                      Kirim ulang pesan
                    </Button>
                  </section>
                )}

                {waitingBuyerConfirm && (
                  <section
                    aria-label="Nomor belum dikonfirmasi"
                    className="space-y-3.5 rounded-2xl border border-primary/40 bg-primary-soft/35 p-5 shadow-card"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden
                        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
                      >
                        <Clock className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-foreground">Menunggu pembeli</h2>
                        <p className="mt-1 text-sm leading-relaxed text-foreground/85">
                          Pembeli belum menekan &quot;Ya, ini pesanan saya&quot; di WhatsApp-nya. Pesanan belum bisa diterima, dan batal sendiri bila sampai satu jam tidak dikonfirmasi.
                        </p>
                      </div>
                    </div>
                    {canBlockNumber && <BlockNumberButton storeId={store.storeId} phone={order.buyerPhone} />}
                  </section>
                )}

                {(order.parent || order.addOns.length > 0) && (
                  <section aria-label="Tambahan pesanan" className="space-y-3.5 rounded-2xl border bg-card p-5 shadow-card">
                    <div className="flex items-center gap-2 border-b pb-3">
                      <ShoppingBag aria-hidden className="size-4 text-primary-strong" />
                      <h2 className="text-base font-extrabold">Pesanan Tambahan</h2>
                    </div>

                    {order.parent && (
                      <div className="space-y-2 rounded-xl bg-surface/80 p-3.5 text-sm">
                        <p className="leading-relaxed text-foreground">
                          Tambahan untuk <strong className="font-extrabold">{order.parent.code}</strong>
                        </p>
                        <Button asChild variant="outline" className="w-full justify-between">
                          <Link href={`/pedagang/pesanan/${order.parent.id}`}>
                            <span>Buka pesanan {order.parent.code}</span>
                            <ChevronRight aria-hidden className="size-4" />
                          </Link>
                        </Button>
                      </div>
                    )}

                    {order.addOns.length > 0 && (
                      <ul className="divide-y rounded-xl border bg-surface/50">
                        {order.addOns.map((a) => (
                          <li key={a.id}>
                            <Link
                              href={`/pedagang/pesanan/${a.id}`}
                              className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-foreground">Tambahan {a.code}</p>
                                <Badge
                                  tone={a.status === 'siap_diambil' || a.status === 'selesai' ? 'success' : a.status === 'dibatalkan' || a.status === 'konfirmasi_harga' || a.status === 'menunggu_bayar' ? 'warning' : 'neutral'}
                                  className="mt-1"
                                >
                                  {ORDER_STATUS_LABELS[a.status]}
                                </Badge>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <span className="text-sm font-extrabold tabular-nums text-foreground">
                                  {formatRupiah(a.total)}
                                </span>
                                <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                              </div>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}
                {order.paymentMethod === 'qris' && order.status === 'menunggu_bayar' && (
                  <PaymentProofPanel
                    order={order} storeId={store.storeId} sending={sending} onSend={send}
                    canAnswer={store.permissions.includes('pesanan.proses')}
                  />
                )}

                <section aria-labelledby="ringkasan-bayar" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
                  <div className="flex items-center justify-between gap-2 border-b pb-3">
                    <div className="flex items-center gap-2">
                      <CreditCard aria-hidden className="size-4 text-primary-strong" />
                      <h2 id="ringkasan-bayar" className="text-base font-extrabold">Ringkasan Pembayaran</h2>
                    </div>
                    <Badge tone={chip.tone}>{chip.label}</Badge>
                  </div>

                  <dl className="divide-y text-sm">
                    <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                      <dt className="text-muted-foreground">Cara bayar</dt>
                      <dd className="font-semibold">
                        {isDelivery && order.paymentMethod === 'bayar_saat_ambil'
                          ? 'Bayar saat sampai'
                          : PAYMENT_LABELS[order.paymentMethod]}
                      </dd>
                    </div>
                    {isDelivery && (
                      <div className="flex items-center justify-between gap-3 py-2">
                        <dt className="text-muted-foreground">Ongkir</dt>
                        <dd className="font-semibold tabular-nums">
                          {order.delivery.fee === 0 ? 'Gratis' : formatRupiah(order.delivery.fee)}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                      <dt className="font-bold text-foreground">{order.status === 'dibatalkan' ? 'Total pesanan (dibatalkan)' : order.finalTotal === null ? 'Perkiraan total' : 'Total bayar'}</dt>
                      <dd className="text-2xl font-extrabold tabular-nums text-primary-strong">
                        {formatRupiah(order.status === 'dibatalkan' ? order.estimatedTotal : order.finalTotal ?? order.estimatedTotal)}
                      </dd>
                    </div>
                  </dl>

                  {order.status === 'siap_diambil' && (
                    <p className="rounded-xl bg-primary-soft/70 px-3.5 py-2.5 text-xs font-semibold text-primary-strong">
                      {isDelivery
                        ? say('Minta kode 4 angka dari pembeli saat kurir menyerahkan barang.')
                        : say('Minta kode ambil 4 angka dari pembeli saat barang diambil.')}
                    </p>
                  )}

                  {(action?.kind === 'serahkan' || step || (order.status === 'baru' && order.canAcceptDirectly && canConfirm) || canCancel) && (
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
                          {say('Ada barang habis? Ubah dulu')}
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
                  )}

                  {/* Receipt Actions */}
                  {order.status !== 'dibatalkan' && (() => {
                    const canPrintReceipt = order.status === 'siap_diambil' || order.status === 'selesai';
                    return (
                      <div className="space-y-2 border-t pt-3">
                        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={!canPrintReceipt}
                            onClick={() => {
                              setPrintError('');
                              setReceiptOpen(true);
                            }}
                            className="gap-1.5 text-sm"
                          >
                            <Printer aria-hidden className="size-4" />
                            Cetak struk
                          </Button>
                          {canPrintReceipt ? (
                            <Button asChild variant="outline" className="gap-1.5 text-sm">
                              <a
                                href={buildWhatsAppReceiptUrl(
                                  order.buyerPhone,
                                  buildReceiptWhatsAppText(order, store.name, loadPrinterSettings(store.storeId).footerNote, storeMeta),
                                )}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <MessageCircle aria-hidden className="size-4 text-success-strong" />
                                Kirim struk WA
                              </a>
                            </Button>
                          ) : (
                            <Button type="button" variant="outline" disabled className="gap-1.5 text-sm">
                              <MessageCircle aria-hidden className="size-4" />
                              Kirim struk WA
                            </Button>
                          )}
                        </div>
                        {!canPrintReceipt && (
                          <p className="text-center text-xs text-muted-foreground">
                            Aktif setelah pesanan ditandai siap.
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </section>

                <section aria-labelledby="info-pembeli" className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
                  <div className="flex items-center gap-2 border-b pb-3">
                    <User aria-hidden className="size-4 text-primary-strong" />
                    <h2 id="info-pembeli" className="text-base font-extrabold">
                      {isDelivery ? 'Pembeli & Pengiriman' : 'Pembeli & Pengambilan'}
                    </h2>
                  </div>
                  <dl className="divide-y text-sm">
                    <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                      <dt className="text-muted-foreground">Kanal pesanan</dt>
                      <dd className="font-semibold">{sourceLabel(order.source)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
                      <dt className="text-muted-foreground">{isDelivery ? 'Jadwal kirim' : 'Jadwal ambil'}</dt>
                      <dd className="font-semibold capitalize">{pickupText(order)}</dd>
                    </div>
                    {isDelivery && (
                      <>
                        <div className="py-2">
                          <dt className="text-xs font-semibold text-muted-foreground">Alamat kirim</dt>
                          <dd className="mt-0.5 text-sm text-foreground">{order.delivery.address || '-'}</dd>
                          {deliveryMapUrl(order) && (
                            <dd className="mt-1">
                              <a
                                href={deliveryMapUrl(order)!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-12 items-center gap-1.5 text-sm font-bold text-primary-strong underline-offset-2 hover:underline"
                              >
                                <MapPin aria-hidden className="size-4" />
                                Buka di peta
                              </a>
                            </dd>
                          )}
                        </div>
                        {order.delivery.distanceKm !== null && (
                          <div className="flex items-center justify-between gap-3 py-2">
                            <dt className="text-muted-foreground">Jarak</dt>
                            <dd className="font-semibold tabular-nums">{order.delivery.distanceKm} km</dd>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
                          <dt className="text-muted-foreground">Ongkir</dt>
                          <dd className="font-semibold tabular-nums">
                            {order.delivery.fee === 0 ? 'Gratis' : formatRupiah(order.delivery.fee)}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                  {order.note && (
                    <div className="rounded-xl bg-surface/80 p-3 text-xs leading-relaxed text-foreground">
                      <span className="font-bold text-muted-foreground">Catatan pembeli: </span>
                      “{order.note}”
                    </div>
                  )}
                  {canBlockNumber && !waitingBuyerConfirm && (
                    <div className="border-t pt-3">
                      <BlockNumberButton storeId={store.storeId} phone={order.buyerPhone} />
                    </div>
                  )}
                </section>
              </aside>
            </div>
          </div>
        )}
      </div>

      {/* Receipt Preview Drawer */}
      <PreviewDrawer
        open={receiptOpen}
        onOpenChange={setReceiptOpen}
        title={`Struk Pesanan #${order.number}`}
        subtitle={`${store.name} · ${order.buyerName}`}
        footer={(
          <div className="w-full space-y-2">
            <ReceiptPrintActions
              order={order}
              storeId={store.storeId}
              storeName={store.name}
              storeMeta={storeMeta}
              onBrowserPrint={() => setNotice('Jendela cetak struk dibuka.')}
              onBluetoothSuccess={() => setNotice('Struk dikirim ke printer Bluetooth.')}
              onError={setPrintError}
            />
            <Button asChild variant="outline" className="w-full gap-1.5">
              <a
                href={buildWhatsAppReceiptUrl(
                  order.buyerPhone,
                  buildReceiptWhatsAppText(order, store.name, loadPrinterSettings(store.storeId).footerNote, storeMeta),
                )}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle aria-hidden className="size-4 text-success-strong" />
                Kirim struk via WhatsApp
              </a>
            </Button>
          </div>
        )}
      >
        <div className="space-y-4">
          <PrinterStatusBar storeId={store.storeId} />
          <FormError message={printError} />
          <ThermalReceiptCard
            order={order}
            storeId={store.storeId}
            storeName={store.name}
            storeMeta={storeMeta}
            extraMeta={[{ label: 'Ambil', value: pickupText(order) }]}
          />
        </div>
      </PreviewDrawer>

      <CancelSheet open={cancelling} buyerName={order.buyerName} sending={sending} onClose={() => setCancelling(false)}
        canNoShow={order.status !== 'baru' && order.status !== 'konfirmasi_harga'}
        onCancel={(reason, noShow) => send(() => api.request('cancelMerchantOrder', { params, body: { reason, noShow } }),
          () => 'Pesanan dibatalkan. Pembeli sudah dikabari.')} />
      {!confirming && (action?.kind === 'serahkan' || step) && (
        <div className="fixed inset-x-0 bottom-16 z-20 flex items-center justify-between gap-3 border-t bg-card/95 px-4 py-3 shadow-md backdrop-blur-xs lg:hidden">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-muted-foreground">
              {order.status === 'dibatalkan' ? 'Total pesanan (dibatalkan)' : order.finalTotal === null ? 'Perkiraan total' : 'Total bayar'}
            </p>
            <p className="truncate text-base font-extrabold tabular-nums text-foreground">
              {formatRupiah(order.status === 'dibatalkan' ? order.estimatedTotal : order.finalTotal ?? order.estimatedTotal)}
            </p>
          </div>
          {action?.kind === 'serahkan' ? (
            <Button asChild size="lg" className="shrink-0">
              <Link href={pickupHref(order.id)}>{action.label}</Link>
            </Button>
          ) : step ? (
            <Button
              size="lg"
              loading={sending}
              onClick={() => send(() => runAction(store.storeId, order, step.kind), () => '')}
              className="shrink-0"
            >
              {step.label}
            </Button>
          ) : null}
        </div>
      )}
    </main>
  );
}
